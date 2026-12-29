package exam

import (
	"slices"
	"testing"
)

func TestOptionOrderIsAStablePermutation(t *testing.T) {
	for n := 2; n <= 6; n++ {
		got := OptionOrder("a1b2c3/1", "q01", n)
		if !slices.Equal(got, OptionOrder("a1b2c3/1", "q01", n)) {
			t.Errorf("n=%d: two calls gave two orders", n)
		}
		if len(got) != n {
			t.Fatalf("n=%d: order = %v, want every option once", n, got)
		}
		for i, v := range slices.Sorted(slices.Values(got)) {
			if v != i {
				t.Fatalf("n=%d: %v is not a permutation", n, got)
			}
		}
	}
}

func TestOptionOrderSpreadsTheAnswerOverEveryPlace(t *testing.T) {
	const attempts = 4000
	var places [4]int
	for i := range attempts {
		order := OptionOrder(string(rune('a'+i%26))+string(rune('0'+i/26%10))+string(rune('A'+i/260)), "q01", 4)
		places[slices.Index(order, 2)]++
	}
	for place, n := range places {
		if n < attempts/5 || n > attempts*3/10 {
			t.Errorf("option 2 was shown at place %d in %d of %d attempts: %v", place, n, attempts, places)
		}
	}
}

func TestOptionOrderWithoutAnAttempt(t *testing.T) {
	if got := OptionOrder("", "q01", 4); got != nil {
		t.Errorf("order = %v, want none before an attempt starts", got)
	}
	if got := OptionOrder("a1b2c3/1", "q01", 0); got != nil {
		t.Errorf("order = %v, want none for a hands-on question", got)
	}
}
