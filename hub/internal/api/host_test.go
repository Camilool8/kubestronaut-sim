package api

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"kubestronaut-sim/hub/internal/auth"
)

func TestHostIsCheckedWhenNothingElseIdentifiesAnyone(t *testing.T) {
	ask := func(mode auth.Mode, host string) int {
		s, _ := newServer(t, mode)
		r := httptest.NewRequest(http.MethodGet, "/api/me", nil)
		r.Host = host
		return do(s, r).Code
	}

	// newServer's BaseURL is https://hub.example.
	for _, host := range []string{
		"hub.example", "HUB.example.:443", "localhost:8080", "127.0.0.1:8080", "[::1]:8080",
		"10.0.0.7:8080", "sim", "sim.kubestronaut.svc.cluster.local", "box.local:8080",
	} {
		if code := ask(auth.ModeNone, host); code != http.StatusOK {
			t.Errorf("%q = %d, want 200", host, code)
		}
	}
	for _, host := range []string{"", "evil.example:8080", "a.hub.example", "localhost.evil.example"} {
		if code := ask(auth.ModeNone, host); code != http.StatusMisdirectedRequest {
			t.Errorf("%q = %d, want 421", host, code)
		}
	}

	// A login cookie is bound to the real name, so a rebound one has none.
	for _, mode := range []auth.Mode{auth.ModeGitHub, auth.ModeHeader} {
		if code := ask(mode, "evil.example"); code != http.StatusOK {
			t.Errorf("%s mode = %d, want the gate off", mode, code)
		}
	}
}
