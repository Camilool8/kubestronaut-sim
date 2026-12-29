package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"kubestronaut-sim/facilitator/internal/bootstate"
	"kubestronaut-sim/facilitator/internal/exam"
	"kubestronaut-sim/facilitator/internal/history"
	"kubestronaut-sim/facilitator/internal/session"
	"kubestronaut-sim/facilitator/internal/web"
)

type Grader func()

type PracticeGrader func() (json.RawMessage, error)

type server struct {
	ex       *exam.Exam
	bankDir  string
	mgr      *session.Manager
	grade    Grader
	desktop  http.Handler
	ui       fs.FS
	boot     *bootstate.Reader
	practice PracticeGrader

	hist  *history.Store
	banks BanksFetcher

	control http.Handler

	docsOpener DocsOpener

	allowedHosts AllowedHosts

	seeder    Seeder
	prepMu    sync.Mutex
	prep      *prep
	prepError string
	prepGen   uint64
	seeded    *seededSet
	// A reset or switch was accepted and is not yet known to have succeeded.
	rebuilding bool
	probeOnce  sync.Once

	prepFile string
	prepBank string
}

func New(ex *exam.Exam, bankDir string, mgr *session.Manager, grade Grader, desktop, control http.Handler, ui fs.FS, boot *bootstate.Reader, practice PracticeGrader, opts ...Option) http.Handler {
	s := &server{ex: ex, bankDir: bankDir, mgr: mgr, grade: grade, desktop: desktop, control: control, ui: ui, boot: boot, practice: practice}
	for _, opt := range opts {
		opt(s)
	}

	if s.seedRequired() {
		if ids := mgr.QuestionIDs(); len(ids) > 0 {
			s.seeded = newSeededSet(ids)
		}
	}
	s.prepBank = mgr.Snapshot().Bank
	s.restorePrep()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", handleHealthz)
	mux.HandleFunc("GET /api/boot", s.handleBoot)
	mux.HandleFunc("GET /api/exam", s.handleExam)

	mux.HandleFunc("GET /api/exam/tips", s.handleExamTips)
	mux.HandleFunc("GET /api/questions/{id}", s.handleQuestion)
	mux.HandleFunc("GET /api/questions/{id}/solution", s.handleSolution)
	mux.HandleFunc("GET /api/questions/{id}/hints/{n}", s.handleHint)
	mux.HandleFunc("GET /api/questions/{id}/docs", s.handleDocs)
	mux.HandleFunc("POST /api/questions/{id}/docs/open", s.handleDocsOpen)

	mux.HandleFunc("PUT /api/questions/{id}/answer", s.handleAnswerPut)
	mux.HandleFunc("GET /api/answers", s.handleAnswersGet)
	mux.HandleFunc("POST /api/session/start", s.handleSessionStart)
	mux.HandleFunc("POST /api/session/begin", s.handleSessionBegin)
	mux.HandleFunc("PUT /api/session/focus", s.handleSessionFocus)
	mux.HandleFunc("GET /api/session", s.handleSessionGet)
	mux.HandleFunc("POST /api/session/end", s.handleSessionEnd)
	mux.HandleFunc("POST /api/session/grade", s.handlePracticeGrade)
	mux.HandleFunc("GET /api/results", s.handleResults)
	mux.HandleFunc("DELETE /api/session", s.handleSessionDelete)

	mux.HandleFunc("GET /api/history", s.handleHistoryGet)
	mux.HandleFunc("DELETE /api/history", s.handleHistoryDelete)
	mux.HandleFunc("GET /api/history/summary", s.handleHistorySummary)
	mux.HandleFunc("GET /api/history/export", s.handleHistoryExport)
	mux.HandleFunc("POST /api/history/import", s.handleHistoryImport)
	mux.HandleFunc("GET /api/catalog", s.handleCatalog)

	mux.Handle("/api/control/", s.controlProxy())

	mux.Handle("/desktop", desktop)
	mux.Handle("/desktop/", desktop)

	shell := web.Handler(s.ui)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeJSONError(w, http.StatusNotFound, "not found")
			return
		}
		shell.ServeHTTP(w, r)
	})

	return crossOriginGate(mux, s.allowedHosts)
}

// crossOriginGate refuses state-changing requests that a page on another
// origin made. It wraps the whole mux rather than individual handlers, so the
// /api/control/ proxy is covered by the same check as everything routed here,
// and a route added later cannot forget it.
//
// The gate is needed because nothing else stops it. No handler requires a JSON
// content type, so a text/plain POST is a CORS simple request that needs no
// preflight, and POST /api/session/end reads no body at all — so any tab could
// end a live attempt and start grading. Binding to 127.0.0.1 is no defence:
// the request originates in the candidate's own browser.
//
// http.CrossOriginProtection allows GET, HEAD and OPTIONS unconditionally, and
// for every other method allows the request only when Sec-Fetch-Site says
// same-origin or none, or when neither Sec-Fetch-Site nor Origin is present.
// That last case is what keeps ./sim, tests/smoke.sh and every other curl
// working: they send neither header. A page cannot suppress either header, so
// it cannot reach POST /api/session/end or POST /api/control/reset. Rejected
// requests get 403.
//
// No trusted origins and no bypass patterns are configured. Hosted mode puts
// the hub in front, which makes this same check against the name the browser
// used and then drops Origin and Sec-Fetch-Site.
//
// A WebSocket handshake is the exception to "GET is safe": the browser lets any
// page open one, and the desktop's takes keystrokes. It is checked as a write.
// Sec-Fetch-Site cannot be counted on there, as not every browser sends it on a
// handshake and none does over plain http to a LAN address, so Origin is then
// compared with Host. A proxy in front therefore has to keep Host; over plain
// http its writes are refused otherwise. For the desktop alone, the exact name
// in SIM_ALLOWED_HOSTS is enough, unless the browser says the page is from
// another site.
func crossOriginGate(h http.Handler, listed AllowedHosts) http.Handler {
	protection := http.NewCrossOriginProtection()
	gated := protection.Handler(h)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Upgrade") != "" {
			write := r.Clone(r.Context())
			write.Method = http.MethodPost
			site := r.Header.Get("Sec-Fetch-Site")
			elsewhere := site == "cross-site" || site == "same-site"
			if err := protection.Check(write); err != nil &&
				(elsewhere || !listed.listsOrigin(r.Header.Get("Origin"), r.Host)) {
				http.Error(w, err.Error(), http.StatusForbidden)
				return
			}
		}
		gated.ServeHTTP(w, r)
	})
}

func handleHealthz(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("ok"))
}

type examResponse struct {
	Name  string `json:"name"`
	Title string `json:"title"`

	Certification     string `json:"certification,omitempty"`
	ExamType          string `json:"examType"`
	DurationSeconds   int    `json:"durationSeconds"`
	PassingScore      int    `json:"passingScore"`
	KubernetesVersion string `json:"kubernetesVersion"`

	QuestionCount int                `json:"questionCount"`
	Questions     []examQuestionInfo `json:"questions"`

	Environment *environmentInfo `json:"environment,omitempty"`

	Modes []examMode `json:"modes"`

	Domains []domainInfo `json:"domains"`

	HasTips bool `json:"hasTips,omitempty"`

	// Whether the draw is stratified by level as well as by domain. The
	// per-question tier deliberately stays server-side: it shapes the
	// draw, it is not something to brace a candidate with mid-attempt.
	LevelMixed bool `json:"levelMixed,omitempty"`

	// The language the bank is written in, and the others every question
	// can be served in. Absent translations means the bank has none.
	Language     string   `json:"language,omitempty"`
	Translations []string `json:"translations,omitempty"`
}

type environmentInfo struct {
	Provider string `json:"provider,omitempty"`
	Nodes    int    `json:"nodes,omitempty"`
}

type domainInfo struct {
	Name          string `json:"name"`
	WeightPct     int    `json:"weightPct"`
	QuestionCount int    `json:"questionCount"`
}

type examMode struct {
	ID              string `json:"id"`
	DurationSeconds int    `json:"durationSeconds"`
	Untimed         bool   `json:"untimed"`

	HelpAllowed bool `json:"helpAllowed"`

	GradesPerTask bool `json:"gradesPerTask"`

	Recorded bool `json:"recorded"`

	Recommended bool `json:"recommended"`
}

type examQuestionInfo struct {
	ID          string `json:"id"`
	Title       string `json:"title,omitempty"`
	Instance    string `json:"instance,omitempty"`
	Domain      string `json:"domain"`
	Weight      int    `json:"weight"`
	TotalPoints int    `json:"totalPoints"`
	HintCount   int    `json:"hintCount"`
	DocsCount   int    `json:"docsCount"`
	Multi       bool   `json:"multi,omitempty"`

	TargetSeconds int  `json:"targetSeconds,omitempty"`
	TargetDerived bool `json:"targetDerived,omitempty"`
}

func (s *server) handleExam(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	pool := s.questionsForExamResponse()
	resp := examResponse{
		Name:              s.ex.Name,
		Title:             s.ex.Title,
		Certification:     s.ex.Certification,
		ExamType:          s.ex.Type,
		DurationSeconds:   int(s.ex.Duration.Seconds()),
		PassingScore:      s.ex.PassingScore,
		KubernetesVersion: s.ex.KubernetesVersion,
		QuestionCount:     s.declaredQuestionCount(),
		HasTips:           s.ex.HasTips,
		LevelMixed:        len(s.ex.DifficultyMix) > 0,
		Language:          s.ex.Language,
		Translations:      s.ex.Translations,

		Questions: make([]examQuestionInfo, 0, len(pool)),
	}
	if env := s.ex.Environment; env.Provider != "" || env.Nodes > 0 {
		resp.Environment = &environmentInfo{Provider: env.Provider, Nodes: env.Nodes}
	}
	for _, q := range pool {
		info := examQuestionInfo{
			ID:        q.ID,
			Title:     q.Title,
			Instance:  q.Instance,
			Domain:    q.Domain,
			Weight:    q.Weight,
			HintCount: q.HintCount,
			DocsCount: len(q.Docs),
			Multi:     q.Multi,
		}
		info.TargetSeconds, info.TargetDerived = exam.TargetSeconds(s.ex, q)
		if s.ex.Type == exam.TypeMCQ {
			info.TotalPoints = q.Weight
		} else {
			info.TotalPoints = totalPoints(q)
		}
		resp.Questions = append(resp.Questions, info)
	}
	resp.Domains = s.domainInfo()

	resp.Modes = make([]examMode, 0, 3)
	for _, mode := range session.Modes() {
		d := s.durationFor(mode)
		resp.Modes = append(resp.Modes, examMode{
			ID:              mode,
			DurationSeconds: int(d.Seconds()),
			Untimed:         d == 0,
			HelpAllowed:     session.HelpAllowed(mode),
			GradesPerTask:   session.GradesPerTask(mode),
			Recorded:        session.Recorded(mode),
			Recommended:     session.Recommended(mode),
		})
	}
	writeJSON(w, http.StatusOK, resp)
}

type tipsResponse struct {
	Markdown string `json:"markdown"`
}

func (s *server) handleExamTips(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	md, err := os.ReadFile(exam.TipsPath(s.bankDir))
	if err != nil {
		writeJSONError(w, http.StatusNotFound, "this exam ships no tips")
		return
	}
	writeJSON(w, http.StatusOK, tipsResponse{Markdown: string(md)})
}

func totalPoints(q exam.Question) int {
	total := 0
	for _, c := range q.Checks {
		if !c.Skip {
			total += c.Points
		}
	}
	return total
}

func (s *server) domainInfo() []domainInfo {
	counts := make(map[string]int, len(s.ex.Domains))
	for _, q := range s.ex.Questions {
		counts[q.Domain]++
	}

	out := make([]domainInfo, 0, len(s.ex.Domains))
	for _, d := range s.ex.Domains {
		out = append(out, domainInfo{
			Name:          d.Name,
			WeightPct:     d.WeightPct,
			QuestionCount: counts[d.Name],
		})
	}
	return out
}

func (s *server) declaredQuestionCount() int {

	if ids := s.mgr.QuestionIDs(); len(ids) > 0 {
		return len(ids)
	}
	if exam.Pooled(s.ex) {
		return s.ex.ExamLength
	}
	return len(s.ex.Questions)
}

func (s *server) questionsForExamResponse() []exam.Question {
	ids := s.mgr.QuestionIDs()
	if len(ids) == 0 {
		return s.ex.Questions
	}
	out := make([]exam.Question, 0, len(ids))
	for _, id := range ids {
		if q, ok := s.findQuestion(id); ok {
			out = append(out, q)
		}
	}
	return out
}

func (s *server) findQuestion(id string) (exam.Question, bool) {

	if s.ex == nil {
		return exam.Question{}, false
	}
	if ids := s.mgr.QuestionIDs(); len(ids) > 0 {
		inSubset := false
		for _, want := range ids {
			if want == id {
				inSubset = true
				break
			}
		}
		if !inSubset {
			return exam.Question{}, false
		}
	}
	for _, q := range s.ex.Questions {
		if q.ID == id {
			return q, true
		}
	}
	return exam.Question{}, false
}

type questionResponse struct {
	ID       string   `json:"id"`
	Title    string   `json:"title,omitempty"`
	Instance string   `json:"instance,omitempty"`
	Domain   string   `json:"domain"`
	Markdown string   `json:"markdown"`
	Options  []string `json:"options,omitempty"`
	Multi    bool     `json:"multi,omitempty"`

	// The order to show the options in, as indices into them. Absent before
	// an attempt starts and on hands-on questions.
	OptionOrder []int `json:"optionOrder,omitempty"`

	// The language the markdown and options are in.
	Language string `json:"language,omitempty"`
}

// attemptLanguage is the language the running (or ended) attempt was
// started in, or the bank's own when none was asked for. A translation
// that vanished since the start is a bank edit mid-attempt, which the
// caller reports as a 500 rather than silently falling back to English.
func (s *server) attemptLanguage() string {
	lang := s.mgr.Snapshot().Language
	if !s.ex.Translated(lang) {
		return s.ex.Language
	}
	return lang
}

func (s *server) handleQuestion(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	id := r.PathValue("id")
	q, ok := s.findQuestion(id)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "unknown question "+id)
		return
	}

	resp := questionResponse{
		ID:       q.ID,
		Title:    q.Title,
		Instance: q.Instance,
		Domain:   q.Domain,
		Options:  q.Options,
		Multi:    q.Multi,
		Language: s.attemptLanguage(),

		OptionOrder: exam.OptionOrder(s.mgr.AttemptToken(), q.ID, len(q.Options)),
	}
	if s.ex.Translated(resp.Language) {
		tr, err := exam.ReadTranslation(s.bankDir, id, resp.Language)
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp.Markdown = tr.Question
		if len(tr.Options) > 0 {
			resp.Options = tr.Options
		}
	} else {
		md, err := os.ReadFile(filepath.Join(s.bankDir, id, "question.md"))
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp.Markdown = string(md)
	}

	writeJSON(w, http.StatusOK, resp)
}

type solutionResponse struct {
	ID       string `json:"id"`
	Markdown string `json:"markdown"`
	Language string `json:"language,omitempty"`

	Docs []solutionDoc `json:"docs,omitempty"`
}

type solutionDoc struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

func (s *server) handleSolution(w http.ResponseWriter, r *http.Request) {

	snap := s.mgr.Snapshot()
	if snap.State != "ended" && !session.HelpAllowed(snap.Mode) {
		writeJSONError(w, http.StatusForbidden, "solutions are available once the session has ended")
		return
	}

	id := r.PathValue("id")
	q, ok := s.findQuestion(id)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "unknown question "+id)
		return
	}

	resp := solutionResponse{ID: id, Language: s.attemptLanguage()}
	if s.ex.Translated(resp.Language) {
		tr, err := exam.ReadTranslation(s.bankDir, id, resp.Language)
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp.Markdown = tr.Solution
	} else {
		md, err := os.ReadFile(filepath.Join(s.bankDir, id, "solution.md"))
		if err != nil {
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp.Markdown = string(md)
	}

	for _, d := range q.Docs {
		resp.Docs = append(resp.Docs, solutionDoc{Label: d.Label, URL: d.URL})
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *server) durationFor(mode string) time.Duration {
	switch mode {
	case session.ModeTraining:
		return 0
	case session.ModeSpeed:
		return s.ex.SpeedDuration
	default:
		return s.ex.Duration
	}
}

type hintResponse struct {
	ID       string `json:"id"`
	Tier     int    `json:"tier"`
	Total    int    `json:"total"`
	Markdown string `json:"markdown"`
}

func (s *server) handleHint(w http.ResponseWriter, r *http.Request) {

	snap := s.mgr.Snapshot()
	if !session.HelpAllowed(snap.Mode) {
		writeJSONError(w, http.StatusForbidden, "hints are available in Training mode only")
		return
	}
	if snap.State == "idle" {
		writeJSONError(w, http.StatusForbidden, "no attempt is running")
		return
	}

	id := r.PathValue("id")
	q, ok := s.findQuestion(id)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "unknown question "+id)
		return
	}

	tier, err := strconv.Atoi(r.PathValue("n"))
	if err != nil || tier < 1 || tier > q.HintCount {
		writeJSONError(w, http.StatusNotFound, "no such hint")
		return
	}

	raw, err := os.ReadFile(exam.HintsPath(s.bankDir, id))
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	tiers := exam.SplitHints(raw)
	if tier > len(tiers) {
		writeJSONError(w, http.StatusNotFound, "no such hint")
		return
	}

	writeJSON(w, http.StatusOK, hintResponse{
		ID: id, Tier: tier, Total: len(tiers), Markdown: tiers[tier-1],
	})
}

type answerResponse struct {
	ID       string `json:"id"`
	Selected []int  `json:"selected"`
}

func (s *server) handleAnswerPut(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	if s.ex.Type != exam.TypeMCQ {
		writeJSONError(w, http.StatusBadRequest, "not a multiple-choice exam")
		return
	}
	if s.mgr.Snapshot().State != "running" {
		writeJSONError(w, http.StatusConflict, "no attempt is running")
		return
	}

	id := r.PathValue("id")
	q, ok := s.findQuestion(id)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "unknown question "+id)
		return
	}

	var body struct {
		Selected []int `json:"selected"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSONError(w, http.StatusBadRequest, "body must be JSON: {\"selected\":[...]}")
		return
	}
	seen := make(map[int]bool, len(body.Selected))
	for _, n := range body.Selected {
		if n < 0 || n >= len(q.Options) {
			writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("selected index %d is out of range", n))
			return
		}
		if seen[n] {
			writeJSONError(w, http.StatusBadRequest, fmt.Sprintf("selected index %d appears twice", n))
			return
		}
		seen[n] = true
	}
	if !q.Multi && len(body.Selected) > 1 {
		writeJSONError(w, http.StatusBadRequest, id+" takes a single answer")
		return
	}

	if err := s.mgr.SetAnswer(id, body.Selected); err != nil {

		if errors.Is(err, session.ErrConflict) {
			writeJSONError(w, http.StatusConflict, "no attempt is running")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, answerResponse{ID: id, Selected: s.mgr.Answers()[id]})
}

type answersResponse struct {
	Answers map[string][]int `json:"answers"`
}

func (s *server) handleAnswersGet(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, answersResponse{Answers: s.mgr.Answers()})
}

func (s *server) handlePracticeGrade(w http.ResponseWriter, r *http.Request) {
	snap := s.mgr.Snapshot()
	if !session.GradesPerTask(snap.Mode) {
		writeJSONError(w, http.StatusForbidden, "scoring mid-attempt is available in Training mode only")
		return
	}
	if snap.State != "running" {
		writeJSONError(w, http.StatusConflict, "no attempt is running")
		return
	}
	if s.practice == nil {
		writeJSONError(w, http.StatusNotImplemented, "practice grading is not available")
		return
	}

	raw, err := s.practice()
	if err != nil {
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	w.Write(raw)
}

type sessionResponse struct {
	State            string `json:"state"`
	Bank             string `json:"bank"`
	StartedAt        string `json:"startedAt"`
	DurationSeconds  int    `json:"durationSeconds"`
	RemainingSeconds int    `json:"remainingSeconds"`
	EndReason        string `json:"endReason"`
	Mode             string `json:"mode"`
	Untimed          bool   `json:"untimed"`

	ElapsedSeconds int `json:"elapsedSeconds"`

	Seed         string   `json:"seed,omitempty"`
	PoolDigest   string   `json:"poolDigest,omitempty"`
	DomainFilter []string `json:"domainFilter,omitempty"`
	Language     string   `json:"language,omitempty"`

	Preparing *preparingInfo `json:"preparing,omitempty"`

	PrepareError string `json:"prepareError,omitempty"`
}

func toSessionResponse(snap session.Snapshot) sessionResponse {
	resp := sessionResponse{
		State:            snap.State,
		Bank:             snap.Bank,
		DurationSeconds:  snap.DurationSeconds,
		RemainingSeconds: snap.RemainingSeconds,
		EndReason:        snap.EndReason,
		Mode:             snap.Mode,
		Untimed:          snap.Untimed,
		ElapsedSeconds:   snap.ElapsedSeconds,
		Seed:             snap.Seed,
		PoolDigest:       snap.PoolDigest,
		DomainFilter:     snap.DomainFilter,
		Language:         snap.Language,
	}
	if !snap.StartedAt.IsZero() {
		resp.StartedAt = snap.StartedAt.Format(time.RFC3339Nano)
	}
	return resp
}

type startResponse struct {
	sessionResponse
	PoolChanged bool `json:"poolChanged,omitempty"`
}

func (s *server) handleSessionStart(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}

	if s.ex.Type != exam.TypeMCQ && !s.bootState().Ready() {
		writeJSONError(w, http.StatusConflict, "the exam environment is still starting")
		return
	}

	if s.ex.Type != exam.TypeMCQ && touchOnly(r) {
		writeJSONErrorCode(w, http.StatusConflict, codeDesktopRequired,
			"this exam runs a Linux desktop beside the questions, so it needs a desktop browser and a keyboard")
		return
	}

	body := startRequest{Mode: session.ModeExam}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil && !errors.Is(err, io.EOF) {
		writeJSONError(w, http.StatusBadRequest, "body must be JSON: {\"mode\":...}")
		return
	}
	if body.Mode == "" {
		body.Mode = session.ModeExam
	}
	if !session.ValidMode(body.Mode) {
		writeJSONError(w, http.StatusBadRequest, "unknown mode "+body.Mode)
		return
	}
	if !s.ex.HasLanguage(body.Language) {
		writeJSONError(w, http.StatusBadRequest, "this exam is not available in language "+body.Language)
		return
	}
	if !s.ex.Translated(body.Language) {
		body.Language = ""
	}

	drawn, err := exam.Draw(s.ex, exam.DrawOptions{Seed: body.Seed, Domains: body.Domains})
	if err != nil {

		if errors.Is(err, exam.ErrDrawRequest) {
			writeJSONError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}

	poolChanged := body.PoolDigest != "" && body.PoolDigest != drawn.PoolDigest

	draw := session.Draw{
		QuestionIDs:  drawn.IDs,
		Seed:         drawn.Seed,
		PoolDigest:   drawn.PoolDigest,
		DomainFilter: drawn.Domains,
		Language:     body.Language,
	}

	if s.seedRequired() {
		s.startPrepared(w, r, body.Mode, draw, poolChanged, body.AwaitStart)
		return
	}

	snap, err := s.mgr.StartDraw(body.Mode, s.durationFor(body.Mode), draw)
	if err != nil {
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, startResponse{
		sessionResponse: toSessionResponse(snap),
		PoolChanged:     poolChanged,
	})
}

func (s *server) startPrepared(w http.ResponseWriter, r *http.Request, mode string, draw session.Draw, poolChanged, awaitStart bool) {
	if s.seeder == nil {

		writeJSONError(w, http.StatusServiceUnavailable,
			"this exam prepares its questions when an attempt starts, and the environment service is not reachable")
		return
	}

	if state := s.mgr.Snapshot().State; state != "idle" {
		writeJSONError(w, http.StatusConflict, "session: start: invalid state transition")
		return
	}

	if err := s.checkClusterFree(draw.QuestionIDs); err != nil {
		writeJSONErrorCode(w, http.StatusConflict, codeEnvironmentNeedsReset, err.Error())
		return
	}

	p, err := s.beginPrepare(r.Context(), mode, s.durationFor(mode), draw, awaitStart)
	if err != nil {
		if errors.Is(err, errPreparing) || errors.Is(err, errPreparingCancelled) {
			writeJSONError(w, http.StatusConflict, err.Error())
			return
		}

		writeJSONError(w, http.StatusConflict, "the exam environment could not be prepared: "+err.Error())
		return
	}

	writeJSON(w, http.StatusAccepted, prepareResponse{
		State:         "preparing",
		Bank:          s.mgr.Snapshot().Bank,
		Mode:          p.mode,
		JobID:         p.jobID,
		QuestionCount: len(p.draw.QuestionIDs),
		Seed:          p.draw.Seed,
		PoolDigest:    p.draw.PoolDigest,
		DomainFilter:  p.draw.DomainFilter,
		PoolChanged:   poolChanged,
		AwaitStart:    p.awaitStart,
	})
}

func (s *server) handleSessionBegin(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	if s.ex.Type != exam.TypeMCQ && touchOnly(r) {
		writeJSONErrorCode(w, http.StatusConflict, codeDesktopRequired,
			"this exam runs a Linux desktop beside the questions, so it needs a desktop browser and a keyboard")
		return
	}
	snap, err := s.beginReadyAttempt()
	switch {
	case errors.Is(err, errNothingPrepared), errors.Is(err, errNotReady), errors.Is(err, session.ErrConflict):
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	case err != nil:
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, toSessionResponse(snap))
}

type startRequest struct {
	Mode string `json:"mode"`

	Seed string `json:"seed"`

	Domains []string `json:"domains"`

	PoolDigest string `json:"poolDigest"`

	AwaitStart bool `json:"awaitStart"`

	// One of the bank's languages; empty or the base language means the
	// bank's own files.
	Language string `json:"language"`
}

func (s *server) handleSessionFocus(w http.ResponseWriter, r *http.Request) {
	if !s.requireExam(w) {
		return
	}
	if s.mgr.Snapshot().State != "running" {
		writeJSONError(w, http.StatusConflict, "no attempt is running")
		return
	}

	var body struct {
		Question string `json:"question"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Question == "" {
		writeJSONError(w, http.StatusBadRequest, "body must be JSON: {\"question\":\"q01\"}")
		return
	}

	if _, ok := s.findQuestion(body.Question); !ok {
		writeJSONError(w, http.StatusNotFound, "unknown question "+body.Question)
		return
	}

	if err := s.mgr.Focus(body.Question); err != nil {

		if errors.Is(err, session.ErrConflict) {
			writeJSONError(w, http.StatusConflict, "no attempt is running")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *server) bootState() bootstate.State {
	if s.boot == nil {
		return bootstate.State{State: bootstate.StateReady, Phase: "ready"}
	}
	return s.boot.Read()
}

func (s *server) handleBoot(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.bootState())
}

func (s *server) handleSessionGet(w http.ResponseWriter, r *http.Request) {

	s.startSeedProbe()

	preparing, prepareError := s.prepSnapshot()
	resp := toSessionResponse(s.mgr.Snapshot())
	if resp.State == "idle" {
		resp.Preparing = preparing
	}
	resp.PrepareError = prepareError
	writeJSON(w, http.StatusOK, resp)
}

func (s *server) handleSessionEnd(w http.ResponseWriter, r *http.Request) {
	if err := s.mgr.End("submitted"); err != nil {
		writeJSONError(w, http.StatusConflict, err.Error())
		return
	}
	if s.grade != nil {
		s.grade()
	}
	writeJSON(w, http.StatusAccepted, toSessionResponse(s.mgr.Snapshot()))
}

func (s *server) handleSessionDelete(w http.ResponseWriter, r *http.Request) {
	s.cancelPrep()
	if err := s.mgr.Reset(); err != nil {
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type gradingResponse struct {
	State string `json:"state"`
}

func (s *server) handleResults(w http.ResponseWriter, r *http.Request) {
	if s.mgr.Snapshot().State != "ended" {
		writeJSONError(w, http.StatusConflict, "session has not ended")
		return
	}

	results, gradeErr, graded := s.mgr.Results()
	if !graded {
		writeJSON(w, http.StatusAccepted, gradingResponse{State: "grading"})
		return
	}
	if gradeErr != "" {
		writeJSONError(w, http.StatusInternalServerError, gradeErr)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write(results)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func writeJSONErrorCode(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]string{"error": msg, "code": code})
}
