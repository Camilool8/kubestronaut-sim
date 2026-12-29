package mcqgrade_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"kubestronaut-sim/facilitator/internal/evaluate"
	"kubestronaut-sim/facilitator/internal/exam"
	"kubestronaut-sim/facilitator/internal/mcqgrade"
)

const i18nBank = "../api/testdata/bank-mcq-i18n"

func TestGradeInWritesTheReviewInTheAttemptLanguage(t *testing.T) {
	ex, err := exam.Load("../api/testdata/exam-mcq-i18n.json", i18nBank)
	if err != nil {
		t.Fatal(err)
	}
	answers := map[string][]int{"q01": {1}, "q02": {0, 2}}

	res := mcqgrade.GradeIn(ex, ex.Name, answers, []string{"q01", "q02"}, i18nBank, "pt", "")
	if res.Questions[0].Earned != 1 || res.Questions[1].Earned != 1 {
		t.Fatalf("scoring changed with the language: %+v", res.Questions)
	}
	if got := strings.Join(res.Questions[0].Options, "|"); got != "Alfa|Bravo|Charlie" {
		t.Errorf("q01 options = %q, want the pt options", got)
	}

	// The base language, asked for explicitly or by omission, is exam.yaml's text.
	for _, lang := range []string{"", "en"} {
		res := mcqgrade.GradeIn(ex, ex.Name, answers, []string{"q01"}, i18nBank, lang, "")
		if got := strings.Join(res.Questions[0].Options, "|"); got != "Alpha|Bravo|Charlie" {
			t.Errorf("lang %q: q01 options = %q, want exam.yaml's", lang, got)
		}
	}

	// A translation that cannot be read must not cost the candidate the
	// grade: the review falls back to the bank's own text for that question.
	res = mcqgrade.GradeIn(ex, ex.Name, answers, []string{"q01"}, t.TempDir(), "pt", "")
	if res.Questions[0].Earned != 1 || res.Questions[0].Options[0] != "Alpha" {
		t.Errorf("unreadable translation: %+v", res.Questions[0])
	}
}

func TestGradeInCarriesTheQuestionText(t *testing.T) {
	ex, err := exam.Load("../api/testdata/exam-mcq-i18n.json", i18nBank)
	if err != nil {
		t.Fatal(err)
	}
	own, err := os.ReadFile(filepath.Join(i18nBank, "q01", "question.md"))
	if err != nil {
		t.Fatal(err)
	}
	tr, err := exam.ReadTranslation(i18nBank, "q01", "pt")
	if err != nil {
		t.Fatal(err)
	}

	grade := func(dir, lang string) evaluate.QuestionResult {
		return mcqgrade.GradeIn(ex, ex.Name, nil, []string{"q01"}, dir, lang, "").Questions[0]
	}

	if q := grade(i18nBank, "pt"); q.Prompt != tr.Question || q.Language != "pt" {
		t.Errorf("pt: prompt = %q, language = %q", q.Prompt, q.Language)
	}
	for _, lang := range []string{"", "en", "xx"} {
		if q := grade(i18nBank, lang); q.Prompt != string(own) || q.Language != "en" {
			t.Errorf("lang %q: prompt = %q, language = %q", lang, q.Prompt, q.Language)
		}
	}
	// No bank to read, so no prompt and no claim about its language.
	if q := grade("", ""); q.Prompt != "" || q.Language != "" {
		t.Errorf("no bank dir: prompt = %q, language = %q", q.Prompt, q.Language)
	}
}
