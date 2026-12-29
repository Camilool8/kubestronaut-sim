package api_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"kubestronaut-sim/facilitator/internal/exam"
	"kubestronaut-sim/facilitator/internal/session"
)

type orderedQuestion struct {
	Options     []string `json:"options"`
	OptionOrder []int    `json:"optionOrder"`
}

func TestMCQQuestionCarriesTheAttemptsOptionOrder(t *testing.T) {
	ts := newMCQTestServer(t, false)
	get := func() orderedQuestion {
		t.Helper()
		rec := ts.do(t, http.MethodGet, "/api/questions/q01")
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, body=%s", rec.Code, rec.Body.String())
		}
		return decodeJSON[orderedQuestion](t, rec)
	}

	if got := get(); got.OptionOrder != nil {
		t.Errorf("order = %v before any attempt, want none", got.OptionOrder)
	}

	// The same seed, started at another moment, is another attempt: that is
	// what "the same questions again" does, and where a letter is remembered.
	seen := map[string]bool{}
	for i := range 12 {
		ts.setNow(epoch.Add(time.Duration(i) * time.Hour))
		if _, err := ts.mgr.StartDraw(session.ModeExam, time.Hour, session.Draw{Seed: "a1b2c3"}); err != nil {
			t.Fatal(err)
		}
		first, again := get(), get()
		if !slices.Equal(first.OptionOrder, again.OptionOrder) {
			t.Fatalf("a reload moved the options: %v then %v", first.OptionOrder, again.OptionOrder)
		}
		want := exam.OptionOrder(ts.mgr.AttemptToken(), "q01", len(first.Options))
		if len(want) == 0 || !slices.Equal(first.OptionOrder, want) {
			t.Fatalf("order = %v, want %v", first.OptionOrder, want)
		}
		key := ""
		for _, n := range first.OptionOrder {
			key += string(rune('0' + n))
		}
		seen[key] = true
		if err := ts.mgr.End("submitted"); err != nil {
			t.Fatal(err)
		}
		if err := ts.mgr.Reset(); err != nil {
			t.Fatal(err)
		}
	}
	if len(seen) < 3 {
		t.Errorf("12 attempts with one seed gave %d orders, want them to differ", len(seen))
	}
}
