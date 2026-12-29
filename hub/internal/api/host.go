package api

import (
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
)

// localHostGate is for AUTH_MODE=none, where no cookie ties a request to this
// hub's name: a hostile site that re-points its own name here (DNS rebinding)
// would be same-origin and signed in. It allows IP literals, names public DNS
// cannot hand out, and HUB_BASE_URL's.
func localHostGate(h http.Handler, baseURL string) http.Handler {
	public := ""
	if u, err := url.Parse(baseURL); err == nil {
		public = strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := r.Host
		if host, _, err := net.SplitHostPort(name); err == nil {
			name = host
		}
		name = strings.ToLower(strings.TrimSuffix(strings.Trim(name, "[]"), "."))

		_, notIP := netip.ParseAddr(name)
		local := !strings.ContainsAny(name, ".:") ||
			strings.HasSuffix(name, ".localhost") || strings.HasSuffix(name, ".local")
		if name != "" && (notIP == nil || local || name == public) {
			h.ServeHTTP(w, r)
			return
		}
		writeError(w, http.StatusMisdirectedRequest,
			"this hub does not answer to that host name — set HUB_BASE_URL to the address you use")
	})
}
