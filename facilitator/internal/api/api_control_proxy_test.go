package api_test

import (
	"net/http"
	"testing"
)

// The conductor checks Host and origin too. It must see neither the browser's
// name for this machine, which may be one it was never told about.
func TestControlProxyDropsTheBrowsersNames(t *testing.T) {
	var host, origin, site string
	control := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, origin, site = r.Host, r.Header.Get("Origin"), r.Header.Get("Sec-Fetch-Site")
		w.WriteHeader(http.StatusAccepted)
	})
	ts, _ := newHandsOnPoolServer(t, nil, control, t.TempDir()+"/session.json")

	rec := ts.doWithHeaders(t, http.MethodPost, "/api/control/reset",
		map[string]string{"Origin": sameOrigin, "Sec-Fetch-Site": "same-origin"})
	if rec.Code != http.StatusAccepted {
		t.Fatalf("reset = %d", rec.Code)
	}
	if host != "" || origin != "" || site != "" {
		t.Errorf("conductor got Host %q, Origin %q, Sec-Fetch-Site %q; want none", host, origin, site)
	}
}
