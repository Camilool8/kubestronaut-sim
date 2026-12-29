package control

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"kubestronaut-sim/conductor/internal/catalog"
	"kubestronaut-sim/conductor/internal/job"
)

var (
	wipeShell     = strings.Join(wipeCmd, " ")
	registryShell = strings.Join(registryWipeCmd, " ")
	markShell     = strings.Join(newAttemptCmd, " ")
)

type fakeEngine struct {
	mu        sync.Mutex
	calls     []string
	execErr   map[string]error
	execExit  map[string]int
	execOut   map[string]string
	execLines map[string][]string
	afterLine func()
}

func (f *fakeEngine) FindContainer(_ context.Context, project, service string) (string, error) {
	f.record("find:" + project + "/" + service)
	return "id-" + service, nil
}

func (f *fakeEngine) Exec(_ context.Context, containerID string, cmd []string, onLine func(string)) (int, string, error) {
	service := strings.TrimPrefix(containerID, "id-")
	f.record("exec:" + service + ":" + strings.Join(cmd, " "))
	if err := f.execErr[service]; err != nil {
		return 0, "", err
	}
	for _, line := range f.execLines[service] {
		onLine(line)
		if f.afterLine != nil {
			f.afterLine()
		}
	}
	return f.execExit[service], f.execOut[service], nil
}

// hangingEngine never answers when a cluster is removed.
type hangingEngine struct{ fakeEngine }

func (h *hangingEngine) Exec(ctx context.Context, containerID string, cmd []string, onLine func(string)) (int, string, error) {
	if strings.Contains(strings.Join(cmd, " "), "kind delete") {
		<-ctx.Done()
		return 0, "", ctx.Err()
	}
	return h.fakeEngine.Exec(ctx, containerID, cmd, onLine)
}

func (f *fakeEngine) Restart(_ context.Context, containerID string, _ int) error {
	f.record("restart:" + strings.TrimPrefix(containerID, "id-"))
	return nil
}

func (f *fakeEngine) record(s string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, s)
}

func (f *fakeEngine) recorded() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.calls...)
}

func newTestController(t *testing.T, eng Engine, facilitator string) *Controller {
	t.Helper()
	return &Controller{
		Engine:         eng,
		Store:          job.NewStore(func() time.Time { return time.Unix(0, 0) }),
		Project:        "kubestronaut-sim",
		FacilitatorURL: facilitator,
		Instances:      []string{"instance-1", "instance-2"},
		Registry:       "registry",
		Desktop:        "desktop",
		HTTPClient:     &http.Client{Timeout: 2 * time.Second},
		VerifyBudget:   500 * time.Millisecond,
		VerifyInterval: 10 * time.Millisecond,
		RemoveBudget:   time.Second,
	}
}

func bankFileHolding(t *testing.T, bank string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "bank")
	if err := os.WriteFile(path, []byte(bank), 0o644); err != nil {
		t.Fatalf("seed bank file: %v", err)
	}
	return path
}

func waitIdle(t *testing.T, s *job.Store) job.Snapshot {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		snap := s.Status()
		if !snap.Busy {
			return snap
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("job did not finish within 5s")
	return job.Snapshot{}
}

func TestResetRunsFullSequenceInOrder(t *testing.T) {
	var deletes, healthz int
	var mu sync.Mutex
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == http.MethodDelete && r.URL.Path == "/api/session":
			deletes++
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/healthz":
			healthz++
			fmt.Fprint(w, "ok")
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)

	j, err := c.StartReset()
	if err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	snap := waitIdle(t, c.Store)

	if snap.LastJob == nil || snap.LastJob.ID != j.ID {
		t.Fatalf("LastJob = %+v, want finished job %s", snap.LastJob, j.ID)
	}
	if snap.LastJob.Error != "" {
		t.Fatalf("job failed: %s", snap.LastJob.Error)
	}
	mu.Lock()
	if deletes != 1 {
		t.Errorf("DELETE /api/session calls = %d, want 1", deletes)
	}
	if healthz == 0 {
		t.Error("verify never polled /healthz")
	}
	mu.Unlock()

	got := eng.recorded()
	want := []string{
		"find:kubestronaut-sim/instance-1",
		"exec:instance-1:" + wipeShell,
		"find:kubestronaut-sim/instance-2",
		"exec:instance-2:" + wipeShell,
		"find:kubestronaut-sim/registry",
		"exec:registry:" + registryShell,
		"find:kubestronaut-sim/k8s-env",
		"exec:k8s-env:bash -c . /banks/_lib/aux-cluster.sh && aux_delete_all || true; kind delete cluster --name sim || true; /opt/sim/bootstrap.sh",
		"find:kubestronaut-sim/instance-1",
		"exec:instance-1:" + markShell,
		"find:kubestronaut-sim/instance-1",
		"restart:instance-1",
		"find:kubestronaut-sim/instance-2",
		"exec:instance-2:" + markShell,
		"find:kubestronaut-sim/instance-2",
		"restart:instance-2",
		"find:kubestronaut-sim/desktop",
		"exec:desktop:" + markShell,
		"find:kubestronaut-sim/desktop",
		"restart:desktop",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Errorf("engine calls:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestResetFailsJobWhenExecExitsNonZero(t *testing.T) {
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	defer facilitator.Close()

	eng := &fakeEngine{
		execExit: map[string]int{"k8s-env": 1},
		execOut:  map[string]string{"k8s-env": "bootstrap: no exam.yaml"},
	}
	c := newTestController(t, eng, facilitator.URL)

	if _, err := c.StartReset(); err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	snap := waitIdle(t, c.Store)

	if snap.LastJob == nil || snap.LastJob.Error == "" {
		t.Fatal("job should fail when an exec exits non-zero")
	}
	if !strings.Contains(snap.LastJob.Error, "no exam.yaml") {
		t.Errorf("error %q should surface the exec output", snap.LastJob.Error)
	}
	for _, call := range eng.recorded() {
		if strings.HasPrefix(call, "restart:") {
			t.Error("restart must not run after the cluster phase failed")
		}
	}
}

// The recreate-cluster phase is the purge path: a candidate has root on every
// kind node and may have wrecked the main cluster or any aux-* cluster, so the
// one command both reset and bank-switch run must delete all of them before
// bootstrapping. The aux deletion is best-effort (|| true) — a bank with no aux
// clusters, or an image predating the helper, must not fail the phase.
func TestBootstrapCmdPurgesAuxClustersFirst(t *testing.T) {
	shell := bootstrapCmd[len(bootstrapCmd)-1]
	aux := strings.Index(shell, ". /banks/_lib/aux-cluster.sh && aux_delete_all || true")
	sim := strings.Index(shell, "kind delete cluster --name sim")
	boot := strings.Index(shell, "/opt/sim/bootstrap.sh")
	if aux < 0 {
		t.Fatalf("bootstrapCmd does not delete the aux-* clusters: %q", shell)
	}
	if sim < 0 || boot < 0 {
		t.Fatalf("bootstrapCmd lost the main-cluster purge or the bootstrap: %q", shell)
	}
	if !(aux < sim && sim < boot) {
		t.Errorf("bootstrapCmd order is aux=%d sim=%d bootstrap=%d, want aux < sim < bootstrap: %q", aux, sim, boot, shell)
	}
}

func TestResetFailsWhenVerifyTimesOut(t *testing.T) {
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)

	if _, err := c.StartReset(); err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	snap := waitIdle(t, c.Store)

	if snap.LastJob == nil || !strings.Contains(snap.LastJob.Error, "verify") {
		t.Fatalf("job error = %+v, want verify failure", snap.LastJob)
	}
}

func TestStartResetRejectsConcurrentJobs(t *testing.T) {
	block := make(chan struct{})
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			<-block
			w.WriteHeader(http.StatusNoContent)
			return
		}
		fmt.Fprint(w, "ok")
	}))
	defer facilitator.Close()

	c := newTestController(t, &fakeEngine{}, facilitator.URL)
	if _, err := c.StartReset(); err != nil {
		t.Fatalf("first StartReset: %v", err)
	}
	if _, err := c.StartReset(); err == nil {
		t.Fatal("second StartReset should be rejected while busy")
	}
	close(block)
	waitIdle(t, c.Store)
}

func healthyFacilitator(t *testing.T) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodDelete && r.URL.Path == "/api/session":
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/healthz":
			fmt.Fprint(w, "ok")
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
}

func switchFacilitator(t *testing.T, sessionState string, examName *string) *httptest.Server {
	t.Helper()
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/session":
			fmt.Fprintf(w, `{"state":%q}`, sessionState)
		case r.Method == http.MethodDelete && r.URL.Path == "/api/session":
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/healthz":
			fmt.Fprint(w, "ok")
		case r.URL.Path == "/api/exam":
			fmt.Fprintf(w, `{"name":%q}`, *examName)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
}

func testCatalogForSwitch(t *testing.T) *catalog.Catalog {
	t.Helper()
	dir := t.TempDir()
	doc := `{"metadata":{"name":"cka-mock-01","title":"CKA"},"spec":{"duration":"120m",
	  "instances":[{"name":"instance-1"},{"name":"instance-2"}],
	  "questions":[{"id":"q01"}]}}`
	if err := os.WriteFile(filepath.Join(dir, "cka-mock-01.json"), []byte(doc), 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}
	c, err := catalog.Load(dir)
	if err != nil {
		t.Fatalf("catalog.Load: %v", err)
	}
	return c
}

func TestSwitchRunsFullSequenceAndWritesBankFile(t *testing.T) {
	examName := "cka-mock-01"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = bankFileHolding(t, "ckad-mock-01")
	c.RestartExtra = []string{"docs-proxy", "facilitator"}

	if _, err := c.StartSwitch("cka-mock-01"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("switch job = %+v, want clean completion", snap.LastJob)
	}

	wrote, err := os.ReadFile(c.BankFile)
	if err != nil || string(wrote) != "cka-mock-01" {
		t.Fatalf("bank file = %q, %v; want cka-mock-01", wrote, err)
	}

	calls := strings.Join(eng.recorded(), "\n")
	for _, needle := range []string{"restart:docs-proxy", "restart:facilitator", "restart:instance-1", "restart:instance-2", "exec:desktop:" + markShell} {
		if !strings.Contains(calls, needle) {
			t.Errorf("engine calls missing %q:\n%s", needle, calls)
		}
	}

	clusterIdx := strings.Index(calls, "exec:k8s-env")
	if clusterIdx < 0 {
		t.Fatal("cluster recreate never ran")
	}
	// Its terminal greets with the exam's name, which the cluster build writes.
	if strings.Index(calls, "restart:desktop") < clusterIdx {
		t.Errorf("the desktop must restart after the new greeting is written:\n%s", calls)
	}
}

func testCatalogWithMCQ(t *testing.T) *catalog.Catalog {
	t.Helper()
	dir := t.TempDir()
	handsOn := `{"metadata":{"name":"cka-mock-01","title":"CKA"},"spec":{"duration":"120m",
	  "instances":[{"name":"instance-1"},{"name":"instance-2"}],
	  "questions":[{"id":"q01"}]}}`
	mcq := `{"metadata":{"name":"kcna-mock","title":"KCNA"},"spec":{"examType":"mcq","duration":"90m",
	  "questions":[{"id":"q01","domain":"D","options":["a","b","c"],"correct":[0]}]}}`
	for name, doc := range map[string]string{"cka-mock-01.json": handsOn, "kcna-mock.json": mcq} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(doc), 0o644); err != nil {
			t.Fatalf("write: %v", err)
		}
	}
	c, err := catalog.Load(dir)
	if err != nil {
		t.Fatalf("catalog.Load: %v", err)
	}
	return c
}

func TestSwitchToMCQBankSkipsClusterRebuild(t *testing.T) {
	examName := "kcna-mock"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = bankFileHolding(t, "cka-mock-01")
	c.RestartExtra = []string{"docs-proxy", "facilitator"}

	j, err := c.StartSwitch("kcna-mock")
	if err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	for _, p := range j.Phases {
		if p.ID == "recreate-cluster" || p.ID == "restart-instances" {
			t.Errorf("mcq switch job advertises phase %q, want it absent", p.ID)
		}
	}

	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("switch job = %+v, want clean completion", snap.LastJob)
	}

	wrote, err := os.ReadFile(c.BankFile)
	if err != nil || string(wrote) != "kcna-mock" {
		t.Fatalf("bank file = %q, %v; want kcna-mock", wrote, err)
	}

	calls := strings.Join(eng.recorded(), "\n")
	if strings.Contains(calls, "bootstrap.sh") {
		t.Errorf("mcq switch ran the cluster rebuild:\n%s", calls)
	}
	// Nothing uses the old cluster again: switching back builds a new one.
	if !strings.Contains(calls, "kind delete cluster --name sim") || !strings.Contains(calls, "aux_delete_all") {
		t.Errorf("mcq switch left the previous exam's clusters running:\n%s", calls)
	}
	if strings.Contains(calls, "restart:instance-") {
		t.Errorf("mcq switch restarted instances:\n%s", calls)
	}
	for _, needle := range []string{wipeShell, "restart:docs-proxy", "restart:facilitator"} {
		if !strings.Contains(calls, needle) {
			t.Errorf("engine calls missing %q:\n%s", needle, calls)
		}
	}
}

func TestSwitchToMCQBankKeepsTheClusterUntilTheNewExamIsLive(t *testing.T) {
	examName := "cka-mock-01"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = bankFileHolding(t, "cka-mock-01")

	if _, err := c.StartSwitch("kcna-mock"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	if snap := waitIdle(t, c.Store); snap.LastJob == nil || snap.LastJob.Error == "" {
		t.Fatalf("switch job = %+v, want a failure", snap.LastJob)
	}
	if calls := strings.Join(eng.recorded(), "\n"); strings.Contains(calls, "kind delete") {
		t.Errorf("the old exam is still being served and lost its cluster:\n%s", calls)
	}
}

func TestSwitchToMCQBankDoesNotWaitForeverForARemoval(t *testing.T) {
	examName := "kcna-mock"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	c := newTestController(t, &hangingEngine{}, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = bankFileHolding(t, "cka-mock-01")
	c.RemoveBudget = 20 * time.Millisecond

	if _, err := c.StartSwitch("kcna-mock"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	if snap := waitIdle(t, c.Store); snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("switch job = %+v, want clean completion", snap.LastJob)
	}
}

func TestSwitchToMCQBankSurvivesAClusterThatCannotBeRemoved(t *testing.T) {
	examName := "kcna-mock"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{execExit: map[string]int{"k8s-env": 1}}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = bankFileHolding(t, "cka-mock-01")

	if _, err := c.StartSwitch("kcna-mock"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	if snap := waitIdle(t, c.Store); snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("switch job = %+v, want clean completion", snap.LastJob)
	}
}

func TestSwitchBetweenMCQBanksRemovesNoCluster(t *testing.T) {
	examName := "kcna-mock"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = bankFileHolding(t, "kcna-mock")

	j, err := c.StartSwitch("kcna-mock")
	if err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	for _, p := range j.Phases {
		if p.ID == "remove-cluster" {
			t.Error("the job advertises removing a cluster that is not there")
		}
	}
	waitIdle(t, c.Store)
	if calls := strings.Join(eng.recorded(), "\n"); strings.Contains(calls, "kind delete") {
		t.Errorf("there was no cluster to remove:\n%s", calls)
	}
}

func TestFirstExamProvisionsRatherThanSwitches(t *testing.T) {
	var deletes int
	var mu sync.Mutex
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/api/session":
			fmt.Fprint(w, `{"state":"idle"}`)
		case r.Method == http.MethodDelete && r.URL.Path == "/api/session":
			mu.Lock()
			deletes++
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/healthz":
			fmt.Fprint(w, "ok")
		case r.URL.Path == "/api/exam":
			fmt.Fprint(w, `{"name":"cka-mock-01"}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)

	c.BankFile = filepath.Join(t.TempDir(), "bank")
	c.RestartExtra = []string{"docs-proxy", "facilitator"}

	j, err := c.StartSwitch("cka-mock-01")
	if err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	if j.Op != "provision" {
		t.Errorf("op = %q, want provision", j.Op)
	}
	for _, p := range j.Phases {
		if p.ID == "end-session" || p.ID == "wipe-instances" {
			t.Errorf("provision job advertises phase %q, want it absent", p.ID)
		}
	}

	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("provision job = %+v, want clean completion", snap.LastJob)
	}

	for _, p := range snap.LastJob.Phases {
		if p.State != job.PhaseDone {
			t.Errorf("phase %q ended in state %q, want done", p.ID, p.State)
		}
	}

	mu.Lock()
	if deletes != 0 {
		t.Errorf("DELETE /api/session calls = %d, want 0: there is no session to end", deletes)
	}
	mu.Unlock()

	wrote, err := os.ReadFile(c.BankFile)
	if err != nil || string(wrote) != "cka-mock-01" {
		t.Fatalf("bank file = %q, %v; want cka-mock-01", wrote, err)
	}

	calls := strings.Join(eng.recorded(), "\n")
	if strings.Contains(calls, wipeShell) || strings.Contains(calls, registryShell) || strings.Contains(calls, markShell) {
		t.Errorf("provision wiped state that cannot exist yet:\n%s", calls)
	}

	for _, needle := range []string{"exec:k8s-env:", "restart:instance-1", "restart:desktop", "restart:facilitator"} {
		if !strings.Contains(calls, needle) {
			t.Errorf("engine calls missing %q:\n%s", needle, calls)
		}
	}
}

func TestResetOnMCQBankSkipsEverythingButTheSession(t *testing.T) {
	var deletes int
	var mu sync.Mutex
	facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodDelete && r.URL.Path == "/api/session":
			mu.Lock()
			deletes++
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/healthz":
			fmt.Fprint(w, "ok")
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = filepath.Join(t.TempDir(), "bank")
	if err := os.WriteFile(c.BankFile, []byte("kcna-mock\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	j, err := c.StartReset()
	if err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	if len(j.Phases) != 2 {
		t.Errorf("mcq reset phases = %+v, want end-session + verify only", j.Phases)
	}

	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("reset job = %+v, want clean completion", snap.LastJob)
	}
	mu.Lock()
	defer mu.Unlock()
	if deletes != 1 {
		t.Errorf("session deletions = %d, want 1", deletes)
	}
	if calls := strings.Join(eng.recorded(), "\n"); calls != "" {
		t.Errorf("mcq reset touched the engine:\n%s", calls)
	}
}

func TestResetOnHandsOnBankStillRebuilds(t *testing.T) {
	facilitator := healthyFacilitator(t)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogWithMCQ(t)
	c.BankFile = filepath.Join(t.TempDir(), "bank")
	if err := os.WriteFile(c.BankFile, []byte("cka-mock-01\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, err := c.StartReset(); err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("reset job = %+v, want clean completion", snap.LastJob)
	}
	if calls := strings.Join(eng.recorded(), "\n"); !strings.Contains(calls, "exec:k8s-env") {
		t.Errorf("hands-on reset skipped the cluster rebuild:\n%s", calls)
	}
}

func TestSwitchSeparatesTheFacilitatorRestartIntoItsOwnPhase(t *testing.T) {
	examName := "cka-mock-01"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	eng := &fakeEngine{}
	c := newTestController(t, eng, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = bankFileHolding(t, "ckad-mock-01")
	c.RestartExtra = []string{"docs-proxy", "facilitator"}

	if _, err := c.StartSwitch("cka-mock-01"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || snap.LastJob.Error != "" {
		t.Fatalf("switch job = %+v, want clean completion", snap.LastJob)
	}

	ids := make([]string, 0, len(snap.LastJob.Phases))
	for _, p := range snap.LastJob.Phases {
		ids = append(ids, p.ID)
	}
	joined := strings.Join(ids, ",")
	if !strings.Contains(joined, "restart-instances,restart-facilitator") {
		t.Fatalf("phase order = %s, want restart-instances then restart-facilitator", joined)
	}
	if strings.Contains(joined, "restart-services") {
		t.Errorf("the combined restart-services phase should be gone, got %s", joined)
	}

	calls := strings.Join(eng.recorded(), "\n")
	if strings.Index(calls, "restart:instance-2") > strings.Index(calls, "restart:facilitator") {
		t.Errorf("facilitator restarted before the instances:\n%s", calls)
	}
}

func TestClusterRebuildPublishesItsOutputAsPhaseDetail(t *testing.T) {
	facilitator := healthyFacilitator(t)
	defer facilitator.Close()

	eng := &fakeEngine{execLines: map[string][]string{
		"k8s-env": {"Ensuring node image", "Preparing nodes", "Installing CNI"},
	}}
	c := newTestController(t, eng, facilitator.URL)

	var seen []string
	eng.afterLine = func() {
		for _, p := range c.Store.Status().Job.Phases {
			if p.ID == "recreate-cluster" {
				seen = append(seen, p.Detail)
			}
		}
	}

	if _, err := c.StartReset(); err != nil {
		t.Fatalf("StartReset: %v", err)
	}
	waitIdle(t, c.Store)

	want := []string{"Ensuring node image", "Preparing nodes", "Installing CNI"}
	if len(seen) != len(want) {
		t.Fatalf("phase detail over time = %q, want %q", seen, want)
	}
	for i := range want {
		if seen[i] != want[i] {
			t.Errorf("detail after line %d = %q, want %q", i, seen[i], want[i])
		}
	}

	snap := c.Store.Status()
	for _, p := range snap.LastJob.Phases {
		if p.Detail != "" {
			t.Errorf("finished phase %s kept detail %q", p.ID, p.Detail)
		}
	}
}

func TestSwitchRefusedWhileSessionRunning(t *testing.T) {
	examName := "ckad-mock-01"
	facilitator := switchFacilitator(t, "running", &examName)
	defer facilitator.Close()

	c := newTestController(t, &fakeEngine{}, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = bankFileHolding(t, "ckad-mock-01")

	_, err := c.StartSwitch("cka-mock-01")
	if !errors.Is(err, ErrSessionRunning) {
		t.Fatalf("StartSwitch during running session = %v, want ErrSessionRunning", err)
	}
	if c.Store.Status().Busy {
		t.Error("refused switch must not leave a job behind")
	}
}

func TestSwitchRejectsUnknownBank(t *testing.T) {
	examName := "ckad-mock-01"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	c := newTestController(t, &fakeEngine{}, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = filepath.Join(t.TempDir(), "bank")

	if _, err := c.StartSwitch("no-such-bank"); !errors.Is(err, ErrInvalidBank) {
		t.Fatalf("StartSwitch(unknown) = %v, want ErrInvalidBank", err)
	}
	if _, err := c.StartSwitch("../etc"); !errors.Is(err, ErrInvalidBank) {
		t.Fatalf("StartSwitch(traversal) = %v, want ErrInvalidBank", err)
	}
}

func TestSwitchVerifyFailsOnExamNameMismatch(t *testing.T) {
	examName := "ckad-mock-01"
	facilitator := switchFacilitator(t, "idle", &examName)
	defer facilitator.Close()

	c := newTestController(t, &fakeEngine{}, facilitator.URL)
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = bankFileHolding(t, "ckad-mock-01")

	if _, err := c.StartSwitch("cka-mock-01"); err != nil {
		t.Fatalf("StartSwitch: %v", err)
	}
	snap := waitIdle(t, c.Store)
	if snap.LastJob == nil || !strings.Contains(snap.LastJob.Error, "cka-mock-01") {
		t.Fatalf("verify must fail naming the expected bank, got %+v", snap.LastJob)
	}
}

func TestBanksReportsActiveFileAndCatalog(t *testing.T) {
	c := newTestController(t, &fakeEngine{}, "http://unused")
	c.Catalog = testCatalogForSwitch(t)
	c.BankFile = filepath.Join(t.TempDir(), "bank")
	if err := os.WriteFile(c.BankFile, []byte("ckad-mock-01\n"), 0o644); err != nil {
		t.Fatalf("write: %v", err)
	}

	body := c.Banks().(map[string]any)
	if body["active"] != "ckad-mock-01" {
		t.Errorf("active = %v, want ckad-mock-01 (trimmed)", body["active"])
	}
	if entries, ok := body["banks"].([]catalog.Entry); !ok || len(entries) != 1 {
		t.Errorf("banks = %#v, want the 1-entry catalog", body["banks"])
	}
}

// A mark that outlives a failed job would wipe the work of the attempt after
// it, the next time the machine starts for any other reason.
func TestAFailedResetLeavesNoMark(t *testing.T) {
	for _, service := range []string{"instance-2", "registry", "k8s-env"} {
		facilitator := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method == http.MethodDelete {
				w.WriteHeader(http.StatusNoContent)
			}
		}))
		eng := &fakeEngine{execExit: map[string]int{service: 1}}
		c := newTestController(t, eng, facilitator.URL)
		if _, err := c.StartReset(); err != nil {
			t.Fatalf("StartReset: %v", err)
		}
		snap := waitIdle(t, c.Store)
		facilitator.Close()
		if snap.LastJob == nil || snap.LastJob.Error == "" {
			t.Fatalf("reset with a failing %s = %+v, want an error", service, snap.LastJob)
		}
		calls := strings.Join(eng.recorded(), "\n")
		if !strings.Contains(calls, "exec:"+service+":") {
			t.Fatalf("the reset stopped before %s: %s", service, snap.LastJob.Error)
		}
		if strings.Contains(calls, "new-attempt") {
			t.Errorf("a reset that failed on %s left a mark:\n%s", service, calls)
		}
	}
}
