package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"kubestronaut-sim/facilitator/internal/api"
)

// Cancelling does not clean the cluster: it still holds the cancelled set of
// questions until it is rebuilt.
func TestCancelThenRebuildThenStartAgain(t *testing.T) {
	seeder := newFakeSeeder()
	ts, _ := newHandsOnPoolTestServer(t, seeder)
	start := func(seed string) (int, string) {
		rec := ts.doJSON(t, http.MethodPost, "/api/session/start", `{"mode":"exam","awaitStart":true,"seed":"`+seed+`"}`)
		return rec.Code, rec.Body.String()
	}

	if code, body := start("aaaaaa"); code != http.StatusAccepted {
		t.Fatalf("first start = %d %s", code, body)
	}
	seeder.set(api.SeedDone, "")
	ts.waitFor(t, "ready", func(b sessionBody) bool { return b.Preparing != nil && b.Preparing.Ready })
	if rec := ts.do(t, http.MethodDelete, "/api/session"); rec.Code != http.StatusNoContent {
		t.Fatalf("cancel = %d", rec.Code)
	}

	code, body := start("bbbbbb")
	if code != http.StatusConflict || !strings.Contains(body, `"code":"environment_needs_reset"`) {
		t.Fatalf("start without a rebuild = %d %s, want 409 environment_needs_reset", code, body)
	}

	if rec := ts.do(t, http.MethodPost, "/api/control/reset"); rec.Code != http.StatusAccepted {
		t.Fatalf("reset = %d", rec.Code)
	}
	if code, body := start("bbbbbb"); code != http.StatusAccepted {
		t.Fatalf("start after the rebuild = %d %s", code, body)
	}
}

type gatedSeeder struct{ in, out chan struct{} }

func (s gatedSeeder) Start(context.Context, []string) (string, error) { return "job-1", nil }
func (s gatedSeeder) Status(context.Context, string) (api.SeedStatus, error) {
	s.in <- struct{}{}
	<-s.out
	return api.SeedStatus{State: api.SeedDone}, nil
}

func TestCancelDuringTheLastStatusPollDoesNotStartTheAttempt(t *testing.T) {
	s := gatedSeeder{make(chan struct{}), make(chan struct{})}
	ts, _ := newHandsOnPoolTestServer(t, s)
	ts.doJSON(t, http.MethodPost, "/api/session/start", `{"mode":"exam"}`)
	<-s.in
	if rec := ts.do(t, http.MethodDelete, "/api/session"); rec.Code != http.StatusNoContent {
		t.Fatalf("cancel = %d", rec.Code)
	}
	close(s.out)
	time.Sleep(50 * time.Millisecond)
	if state := ts.session(t).State; state != "idle" {
		t.Errorf("state after cancel = %q, want idle", state)
	}
}
