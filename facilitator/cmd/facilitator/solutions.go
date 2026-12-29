package main

import (
	"os"
	"path/filepath"

	"kubestronaut-sim/facilitator/internal/evaluate"
	"kubestronaut-sim/facilitator/internal/exam"
)

func withSolutions(res *evaluate.Results, ex *exam.Exam, bankDir string, logf func(string, ...any)) *evaluate.Results {
	if res == nil || bankDir == "" {
		return res
	}

	docs := map[string][]evaluate.Doc{}
	if ex != nil {
		for _, q := range ex.Questions {
			if len(q.Docs) == 0 {
				continue
			}
			list := make([]evaluate.Doc, 0, len(q.Docs))
			for _, d := range q.Docs {
				list = append(list, evaluate.Doc{Label: d.Label, URL: d.URL})
			}
			docs[q.ID] = list
		}
	}

	out := *res
	out.Questions = make([]evaluate.QuestionResult, len(res.Questions))
	copy(out.Questions, res.Questions)
	for i := range out.Questions {
		id := out.Questions[i].ID

		md, err := solutionIn(ex, bankDir, id, out.Questions[i].Language)
		if err != nil {
			logf("history mirror: no reference solution stored for %s: %v", id, err)
			continue
		}
		out.Questions[i].Solution = string(md)
		out.Questions[i].Docs = docs[id]
	}
	return &out
}

func solutionIn(ex *exam.Exam, bankDir, id, lang string) ([]byte, error) {
	if ex != nil && ex.Translated(lang) {
		if tr, err := exam.ReadTranslation(bankDir, id, lang); err == nil && tr.Solution != "" {
			return []byte(tr.Solution), nil
		}
	}
	return os.ReadFile(filepath.Join(bankDir, id, "solution.md"))
}
