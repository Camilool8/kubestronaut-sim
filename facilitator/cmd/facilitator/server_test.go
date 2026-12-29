package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"

	"kubestronaut-sim/facilitator/internal/session"
)

func testServer(t *testing.T, allowedHosts string) *http.Server {
	t.Helper()
	mgr, err := session.New(t.TempDir()+"/session.json", "", 0, time.Now, func() {})
	if err != nil {
		t.Fatal(err)
	}
	none := http.NotFoundHandler()
	desktop := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusTeapot) })
	return newServer(":0", allowedHosts, apiDeps{mgr: mgr, desktop: desktop, control: none, ui: fstest.MapFS{}})
}

func TestServerRefusesAForeignHost(t *testing.T) {
	srv := testServer(t, "sim.example.org")

	for host, want := range map[string]int{
		"evil.example":    http.StatusMisdirectedRequest,
		"localhost:8080":  http.StatusOK,
		"sim.example.org": http.StatusOK,
	} {
		req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		req.Host = host
		rec := httptest.NewRecorder()
		srv.Handler.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Errorf("%q = %d, want %d", host, rec.Code, want)
		}
	}
	if srv.ReadHeaderTimeout != readHeaderTimeout {
		t.Errorf("ReadHeaderTimeout = %v", srv.ReadHeaderTimeout)
	}
}

func TestServerGivesTheAPITheListedNames(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/desktop/websockify", nil)
	req.Host = "facilitator:8080"
	req.Header.Set("Upgrade", "websocket")
	req.Header.Set("Origin", "https://sim.example.org")
	rec := httptest.NewRecorder()
	testServer(t, "sim.example.org").Handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusTeapot {
		t.Errorf("upgrade from a listed name = %d, want the desktop", rec.Code)
	}
}
