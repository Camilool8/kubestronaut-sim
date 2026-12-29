package api

import (
	"bytes"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"kubestronaut-sim/hub/internal/auth"
)

func request(method, path string, headers ...string) *http.Request {
	r := httptest.NewRequest(method, path, strings.NewReader(`{}`))
	r.Host = "localhost:8080"
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	return r
}

func TestWritesFromAnotherOriginAreRefused(t *testing.T) {
	routes := [][2]string{
		{"DELETE", "/api/history"}, {"POST", "/api/history/import"}, {"POST", "/hub/auth/logout"},
		{"POST", "/api/session/start"}, {"POST", "/hub/session/end"},
		{"POST", "/api/control/reset"}, {"POST", "/api/control/switch"}, {"POST", "/api/session/end"},
	}
	for _, mode := range []auth.Mode{auth.ModeGitHub, auth.ModeHeader, auth.ModeNone} {
		s, _ := newServer(t, mode)
		hostedServer, _ := hosted(t, 1, nil)
		s.Sessions = hostedServer.Sessions
		for _, route := range routes {
			for name, headers := range map[string][]string{
				"cross-site":     {"Sec-Fetch-Site", "cross-site"},
				"foreign origin": {"Origin", "https://evil.example"},
			} {
				if w := do(s, request(route[0], route[1], headers...)); w.Code != http.StatusForbidden {
					t.Errorf("%s %s %s, %s = %d, want 403", mode, route[0], route[1], name, w.Code)
				}
			}
		}
	}
}

func TestWritesThatStillPass(t *testing.T) {
	s, _ := newServer(t, auth.ModeGitHub)
	for name, headers := range map[string][]string{
		"no browser headers": nil,
		"same origin":        {"Sec-Fetch-Site", "same-origin"},
		"Origin matches":     {"Origin", "http://localhost:8080"},
		// A proxy that rewrites Host, over plain http.
		"HUB_BASE_URL": {"Origin", "https://hub.example"},
	} {
		if w := do(s, request("POST", "/hub/auth/logout", headers...)); w.Code != http.StatusNoContent {
			t.Errorf("%s = %d, want 204", name, w.Code)
		}
	}

	// GitHub sends the browser back from another site.
	s.Auth.Mode = auth.ModeGitHub
	w := do(s, request("GET", "/hub/auth/callback?state=x", "Sec-Fetch-Site", "cross-site"))
	if w.Code == http.StatusForbidden {
		t.Errorf("OAuth callback = 403")
	}

	// A session Pod posting its attempt is not a browser.
	signer := withIngest(t, s)
	if w := ingest(s, ticket(t, signer, "583231", time.Now().Add(time.Hour)), oneAttempt); w.Code != http.StatusOK {
		t.Errorf("ingest = %d %s", w.Code, w.Body)
	}
}

// The Pod is addressed by its IP, so the browser's headers cannot match there.
// The hub has judged them already.
func TestProxyDropsOriginAndFetchSite(t *testing.T) {
	var seen []string
	s, _ := hosted(t, 1, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Header.Get("Origin")+r.Header.Get("Sec-Fetch-Site"))
	}))
	c := login(t, s, "583231", "octocat")
	ready(t, s, c, "{}")

	r := request("POST", "/api/session/end", "Origin", "http://localhost:8080", "Sec-Fetch-Site", "same-origin")
	r.AddCookie(c)
	if w := do(s, r); w.Code != http.StatusOK {
		t.Fatalf("status = %d %s", w.Code, w.Body)
	}
	if last := seen[len(seen)-1]; last != "" {
		t.Errorf("Pod saw %q", last)
	}
}

// Origin arrives as the browser writes it: lower case, no default port or path.
func TestTheBaseURLIsTrustedHoweverItIsWritten(t *testing.T) {
	for base, origin := range map[string]string{
		"https://Hub.Example/":       "https://hub.example",
		"HTTPS://hub.example:443":    "https://hub.example",
		"http://hub.example:80/sim/": "http://hub.example",
		"https://hub.example:8443/x": "https://hub.example:8443",
		"http://[FD00::1]:80":        "http://[fd00::1]",
	} {
		s, _ := newServer(t, auth.ModeGitHub)
		s.BaseURL = base
		if w := do(s, request("POST", "/hub/auth/logout", "Origin", origin)); w.Code != http.StatusNoContent {
			t.Errorf("HUB_BASE_URL %s, Origin %s = %d, want 204", base, origin, w.Code)
		}
	}
}

func TestAnUnusableBaseURLIsLogged(t *testing.T) {
	var out bytes.Buffer
	log.SetOutput(&out)
	defer log.SetOutput(os.Stderr)

	for _, base := range []string{"hub.example", "ftp://hub.example", "https://"} {
		out.Reset()
		crossOriginGate(http.NotFoundHandler(), base)
		if !strings.Contains(out.String(), "HUB_BASE_URL") || !strings.Contains(out.String(), base) {
			t.Errorf("%q: log = %q", base, out.String())
		}
	}
	out.Reset()
	crossOriginGate(http.NotFoundHandler(), "")
	crossOriginGate(http.NotFoundHandler(), "https://hub.example/")
	if out.Len() != 0 {
		t.Errorf("logged %q for a URL that needs no comment", out.String())
	}
}
