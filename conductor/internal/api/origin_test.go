package api

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func ask(h http.Handler, method, host string, headers ...string) int {
	req := httptest.NewRequest(method, "/api/control/reset", nil)
	if method == http.MethodGet {
		req = httptest.NewRequest(method, "/healthz", nil)
	}
	req.Host = host
	for i := 0; i+1 < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec.Code
}

// The network is internal, but on Linux the host can usually still reach a
// container's address, and so can a web page open on it.
func TestWritesFromAWebPageAreRefused(t *testing.T) {
	ops, h := newTestAPI(t)
	for name, headers := range map[string][]string{
		"cross-site":     {"Sec-Fetch-Site", "cross-site"},
		"same-site":      {"Sec-Fetch-Site", "same-site"},
		"foreign origin": {"Origin", "https://evil.example"},
	} {
		if code := ask(h, http.MethodPost, "172.18.0.5:9000", headers...); code != http.StatusForbidden {
			t.Errorf("%s = %d, want 403", name, code)
		}
	}
	if code := ask(h, http.MethodPost, "172.18.0.5:9000"); code != http.StatusAccepted {
		t.Errorf("no browser headers = %d, want 202; refused writes reached %v", code, ops)
	}
}

func TestHostCheck(t *testing.T) {
	_, h := newTestAPI(t)
	for _, host := range []string{"conductor:9000", "conductor", "localhost:9000", "127.0.0.1:9000", "172.18.0.5", "[::1]:9000", "[fd00::2]"} {
		if code := ask(h, http.MethodGet, host); code != http.StatusOK {
			t.Errorf("%q = %d, want 200", host, code)
		}
	}
	for _, host := range []string{"", "evil.example:9000", "conductor.evil.example", "localhost.evil.example"} {
		if code := ask(h, http.MethodGet, host); code != http.StatusMisdirectedRequest {
			t.Errorf("%q = %d, want 421", host, code)
		}
	}
}
