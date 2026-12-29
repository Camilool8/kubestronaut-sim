package mcqgrade

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"kubestronaut-sim/facilitator/internal/evaluate"
	"kubestronaut-sim/facilitator/internal/exam"
)

const checkName = "answer"

func Grade(ex *exam.Exam, bank string, answers map[string][]int, questionIDs []string) *evaluate.Results {
	return GradeIn(ex, bank, answers, questionIDs, "", "", "")
}

// GradeIn is Grade with the prompt and options in the results written in
// lang (read from the bank at bankDir), the
// language the attempt was sat in, so the review reads the way the
// question did. The key and the scoring are language-independent: an
// answer is an index, and every translation keeps exam.yaml's order.
// A translation that fails to read falls back to the bank's own text
// for that question rather than failing the grade — a review in the
// wrong language is recoverable, a lost score is not.
//
// attempt is the session's AttemptToken. It decides which letter stood beside
// each option, and with that the letters in the messages; never the score.
func GradeIn(ex *exam.Exam, bank string, answers map[string][]int, questionIDs []string, bankDir, lang, attempt string) *evaluate.Results {
	res := &evaluate.Results{
		Bank:         bank,
		GradedAt:     time.Now(),
		PassingScore: ex.PassingScore,
	}

	for _, q := range exam.Subset(ex, questionIDs) {
		selected := answers[q.ID]
		passed := len(selected) > 0 && equal(selected, q.Correct)
		order := exam.OptionOrder(attempt, q.ID, len(q.Options))

		cr := evaluate.CheckResult{
			Name:    checkName,
			Desc:    "Correct answer selected",
			Points:  q.Weight,
			Passed:  passed,
			Message: message(selected, q.Correct, order),
		}
		if passed {
			cr.Earned = q.Weight
		}

		qr := evaluate.QuestionResult{
			ID:       q.ID,
			Title:    q.Title,
			Domain:   q.Domain,
			Earned:   cr.Earned,
			Total:    q.Weight,
			Checks:   []evaluate.CheckResult{cr},
			Selected: selected,
			Correct:  q.Correct,
			Multi:    q.Multi,

			OptionOrder: order,
		}
		qr.Prompt, qr.Options, qr.Language = textIn(ex, bankDir, q, lang)

		res.Questions = append(res.Questions, qr)
	}

	res.Finalize(ex.Domains)
	return res
}

func equal(a, b []int) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func message(selected, correct, order []int) string {
	if len(selected) == 0 {
		return fmt.Sprintf("no answer — correct %s", letters(correct, order))
	}
	return fmt.Sprintf("selected %s — correct %s", letters(selected, order), letters(correct, order))
}

// letters names options by the place they were shown at, in that order.
func letters(indices, order []int) string {
	places := slices.Clone(indices)
	if order != nil {
		for i, option := range indices {
			places[i] = slices.Index(order, option)
		}
		slices.Sort(places)
	}
	out := make([]string, len(places))
	for i, place := range places {
		out[i] = string(rune('A' + place))
	}
	return strings.Join(out, ", ")
}

// textIn is the question as it was sat: prompt, options and their language.
// A translation is taken whole or not at all, so one review never mixes two.
// The prompt and language are empty when there is no bank to read.
func textIn(ex *exam.Exam, bankDir string, q exam.Question, lang string) (string, []string, string) {
	if ex.Translated(lang) {
		tr, err := exam.ReadTranslation(bankDir, q.ID, lang)
		if err == nil && len(tr.Options) == len(q.Options) {
			return tr.Question, tr.Options, lang
		}
	}
	if bankDir == "" {
		return "", q.Options, ""
	}
	md, err := os.ReadFile(filepath.Join(bankDir, q.ID, "question.md"))
	if err != nil {
		return "", q.Options, ""
	}
	return string(md), q.Options, ex.BaseLanguage()
}
