package mcqgrade_test

import (
	"slices"
	"strings"
	"testing"

	"kubestronaut-sim/facilitator/internal/exam"
	"kubestronaut-sim/facilitator/internal/mcqgrade"
)

// The letters in a review are the ones that stood beside the options during
// the attempt, whatever the bank's own order is. The indices are not.
func TestGradeInNamesTheLettersThatWereShown(t *testing.T) {
	ex, err := exam.Load("../api/testdata/exam-mcq-i18n.json", i18nBank)
	if err != nil {
		t.Fatal(err)
	}
	answers := map[string][]int{"q01": {0}, "q02": {0, 2}}

	moved := false
	for _, attempt := range []string{"s/1", "s/2", "s/3", "s/4", "s/5", "s/6"} {
		res := mcqgrade.GradeIn(ex, ex.Name, answers, []string{"q01", "q02"}, i18nBank, "", attempt)
		for _, q := range res.Questions {
			want := exam.OptionOrder(attempt, q.ID, len(q.Options))
			if !slices.Equal(q.OptionOrder, want) {
				t.Fatalf("%s %s: order = %v, want %v", attempt, q.ID, q.OptionOrder, want)
			}
			if q.Options[0] != "Alpha" && q.ID == "q01" {
				t.Errorf("the options themselves were moved: %v", q.Options)
			}
			moved = moved || !slices.IsSorted(want)

			wantMsg := "selected " + shown(want, q.Selected) + " — correct " + shown(want, q.Correct)
			if q.Checks[0].Message != wantMsg {
				t.Errorf("%s %s: message = %q, want %q", attempt, q.ID, q.Checks[0].Message, wantMsg)
			}
		}
		if res.Questions[0].Earned != 0 || res.Questions[1].Earned != 1 {
			t.Errorf("%s: scoring changed with the order: %+v", attempt, res.Questions)
		}
	}
	if !moved {
		t.Fatal("no attempt moved an option, so nothing was tested")
	}
}

func shown(order, indices []int) string {
	var out []string
	for place, option := range order {
		if slices.Contains(indices, option) {
			out = append(out, string(rune('A'+place)))
		}
	}
	return strings.Join(out, ", ")
}
