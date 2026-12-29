package main

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"kubestronaut-sim/facilitator/internal/api"
)

func TestServerRefusesAForeignHost(t *testing.T) {
	built := func(api.Option) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {})
	}
	srv := newServer(":0", "sim.example.org", built)

	for host, want := range map[string]int{
		"evil.example":    http.StatusMisdirectedRequest,
		"localhost:8080":  http.StatusOK,
		"sim.example.org": http.StatusOK,
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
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
