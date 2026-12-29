package api

import "net/http"

// crossOriginGate refuses a write a page on another origin made, in every auth
// mode. HUB_BASE_URL is trusted, for a proxy in front that rewrites Host.
//
// A WebSocket handshake is a GET that takes keystrokes, so it is checked as a
// write. The Pod cannot do it: the hub rewrites Host on the way there.
func crossOriginGate(h http.Handler, baseURL string) http.Handler {
	protection := http.NewCrossOriginProtection()
	// Refused when there is no base URL or it has a path: nothing to trust then.
	_ = protection.AddTrustedOrigin(baseURL)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		check := r
		if r.Header.Get("Upgrade") != "" {
			check = r.Clone(r.Context())
			check.Method = http.MethodPost
		}
		if err := protection.Check(check); err != nil {
			writeError(w, http.StatusForbidden, err.Error())
			return
		}
		h.ServeHTTP(w, r)
	})
}
