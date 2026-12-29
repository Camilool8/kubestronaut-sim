package api_test

import (
	"bytes"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"kubestronaut-sim/facilitator/internal/api"
	"kubestronaut-sim/facilitator/internal/exam"
	"kubestronaut-sim/facilitator/internal/session"
)

func askAs(h http.Handler, host, path string, headers ...string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Host = host
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHostGate(t *testing.T) {
	ok := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {})
	h := api.HostGate(ok, api.ParseAllowedHosts(" Sim.Example.com:443 , *.tail1234.ts.net,, box.lan. "))

	allowed := []string{
		"localhost", "localhost:8080", "LocalHost.:8080", "sim.localhost:8080",
		"127.0.0.1", "127.0.0.1:8080", "192.168.1.20:8080", "10.42.0.7:8080",
		"[::1]", "[::1]:8080", "[fd00::2]:8080", "[fe80::1%en0]:8080",
		"facilitator:8080", "facilitator", "my-mac:8080",
		"my-mac.local:8080", "My-Mac.LOCAL.",
		"sim.example.com", "SIM.example.COM.:8080",
		"pc.tail1234.ts.net:8080", "a.b.tail1234.ts.net",
		"box.lan:8080",
	}
	for _, host := range allowed {
		if rec := askAs(h, host, "/"); rec.Code != http.StatusOK {
			t.Errorf("%q = %d, want 200", host, rec.Code)
		}
	}

	refused := []string{
		"", "evil.example", "evil.example:8080", "EVIL.example.",
		"127.0.0.1.evil.example", "localhost.evil.example", "evil-localhost.example",
		"notlocal.example.local.evil.example",
		"example.com", "a.sim.example.com", "tail1234.ts.net", "eviltail1234.ts.net",
		"::1", "[evil.example]:8080", "[127.0.0.1.evil.example]", "evil.example:80:80",
		".", ":8080", "evil.example/localhost", "evil.example@localhost",
	}
	for _, host := range refused {
		if rec := askAs(h, host, "/"); rec.Code != http.StatusMisdirectedRequest {
			t.Errorf("%q = %d, want 421", host, rec.Code)
		}
	}
}

func TestHostGateEmptyHostBeforeHTTP11(t *testing.T) {
	h := api.HostGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}), api.AllowedHosts{})
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Host, req.Proto, req.ProtoMajor, req.ProtoMinor = "", "HTTP/1.0", 1, 0
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("HTTP/1.0 without Host = %d, want 200", rec.Code)
	}
}

// A rebound name passes the origin check, because Origin and Host agree, so
// every route has to refuse it on the name alone.
func TestHostGateCoversEveryRoute(t *testing.T) {
	ts := newTestServer(t)
	h := api.HostGate(ts.handler, api.AllowedHosts{})

	for _, path := range []string{"/", "/assets/app.js", "/healthz", "/api/exam", "/api/history", "/api/control/status", "/desktop/", "/desktop/websockify"} {
		rec := askAs(h, "evil.example:8080", path,
			"Connection", "Upgrade", "Upgrade", "websocket",
			"Origin", "http://evil.example:8080", "Sec-Fetch-Site", "same-origin")
		if rec.Code != http.StatusMisdirectedRequest {
			t.Errorf("%s = %d, want 421", path, rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "SIM_ALLOWED_HOSTS") {
			t.Errorf("%s body does not name the setting: %q", path, rec.Body.String())
		}
		want := "text/plain"
		if strings.HasPrefix(path, "/api/") {
			want = "application/json"
		}
		if got := rec.Header().Get("Content-Type"); !strings.HasPrefix(got, want) {
			t.Errorf("%s Content-Type = %q, want %s", path, got, want)
		}
	}

	rec := askAs(h, "localhost:8080", "/desktop/websockify",
		"Connection", "Upgrade", "Upgrade", "websocket", "Origin", "http://localhost:8080")
	if rec.Code != http.StatusTeapot {
		t.Errorf("local WebSocket = %d, want it to reach the desktop", rec.Code)
	}

	// The compose healthcheck, the kubelet's probe and a call by service name.
	for _, host := range []string{"127.0.0.1:8080", "10.1.2.3:8080", "facilitator:8080"} {
		if rec := askAs(h, host, "/healthz"); rec.Code != http.StatusOK {
			t.Errorf("/healthz as %q = %d, want 200", host, rec.Code)
		}
	}
}

func TestAllowedHostsSaysWhatItIgnores(t *testing.T) {
	var out bytes.Buffer
	log.SetOutput(&out)
	defer log.SetOutput(os.Stderr)

	hosts := api.ParseAllowedHosts("https://sim.example.com, box.lan/, my box,ok.example")

	for _, bad := range []string{`"https://sim.example.com"`, `"box.lan/"`, `"my box"`} {
		if !strings.Contains(out.String(), bad) {
			t.Errorf("no log line for %s: %q", bad, out.String())
		}
	}
	if strings.Contains(out.String(), "ok.example") {
		t.Errorf("a good entry was reported: %q", out.String())
	}
	h := api.HostGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}), hosts)
	if rec := askAs(h, "ok.example", "/"); rec.Code != http.StatusOK {
		t.Errorf("the good entry = %d", rec.Code)
	}
}

// A proxy that rewrites Host leaves a WebSocket with an Origin that matches
// nothing, and a browser may send no Sec-Fetch-Site to say it is its own.
func TestWebSocketFromAListedName(t *testing.T) {
	h := listedDesktop(t, "sim.example.org")

	for origin, want := range map[string]int{
		"https://sim.example.org":      http.StatusTeapot,
		"https://SIM.example.org:8443": http.StatusTeapot,
		"https://attacker.example":     http.StatusForbidden,
		"http://192.168.1.9":           http.StatusForbidden,
		"null":                         http.StatusForbidden,
	} {
		rec := askAs(h, "facilitator:8080", "/desktop/websockify",
			"Connection", "Upgrade", "Upgrade", "websocket", "Origin", origin)
		if rec.Code != want {
			t.Errorf("Origin %s = %d, want %d", origin, rec.Code, want)
		}
	}

	// Only the handshake: a write is still held to the ordinary rule.
	req := httptest.NewRequest(http.MethodPost, "/api/session/end", nil)
	req.Header.Set("Origin", "https://sim.example.org")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Errorf("POST from a listed name with another Host = %d, want 403", rec.Code)
	}
}

func listedDesktop(t *testing.T, list string) http.Handler {
	t.Helper()
	ex, err := exam.Load(examJSON, bankDir)
	if err != nil {
		t.Fatal(err)
	}
	mgr, err := session.New(t.TempDir()+"/session.json", ex.Name, ex.Duration, time.Now, func() {})
	if err != nil {
		t.Fatal(err)
	}
	return api.New(ex, bankDir, mgr, func() {}, fakeDesktop, fakeControl, fstest.MapFS{}, nil, nil,
		api.WithAllowedHosts(api.ParseAllowedHosts(list)))
}

// A wildcard is every machine of a tailnet, and another port is another
// program: neither may drive the desktop. Nor may a page the browser itself
// says is from elsewhere.
func TestWebSocketAllowanceIsNarrow(t *testing.T) {
	h := listedDesktop(t, "sim.example.org,*.tail1234.ts.net")
	for _, tc := range []struct {
		name, host, origin, site string
		want                     int
	}{
		{"wildcard entry", "facilitator:8080", "https://other.tail1234.ts.net", "", http.StatusForbidden},
		{"the wildcard itself", "facilitator:8080", "https://*.tail1234.ts.net", "", http.StatusForbidden},
		{"another port", "sim.example.org:8080", "http://sim.example.org:3000", "", http.StatusForbidden},
		{"default port against another", "sim.example.org:8080", "https://sim.example.org", "", http.StatusForbidden},
		{"default port written out", "sim.example.org:443", "https://sim.example.org", "", http.StatusTeapot},
		{"cross-site", "facilitator:8080", "https://sim.example.org", "cross-site", http.StatusForbidden},
		{"same-site", "facilitator:8080", "https://sim.example.org", "same-site", http.StatusForbidden},
		{"exact entry", "facilitator:8080", "https://sim.example.org", "", http.StatusTeapot},
	} {
		headers := []string{"Connection", "Upgrade", "Upgrade", "websocket", "Origin", tc.origin}
		if tc.site != "" {
			headers = append(headers, "Sec-Fetch-Site", tc.site)
		}
		if rec := askAs(h, tc.host, "/desktop/websockify", headers...); rec.Code != tc.want {
			t.Errorf("%s = %d, want %d", tc.name, rec.Code, tc.want)
		}
	}
}
