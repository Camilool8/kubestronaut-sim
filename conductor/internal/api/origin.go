package api

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// guard keeps web pages out. The network is internal, but on Linux the host can
// usually reach a container's address, so a browser there can too: writes from
// another origin are refused, and so is a name a hostile site could have
// pointed here. The callers use a service name or an address.
func guard(h http.Handler) http.Handler {
	gated := http.NewCrossOriginProtection().Handler(h)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := r.Host
		if host, _, err := net.SplitHostPort(name); err == nil {
			name = host
		}
		name = strings.TrimSuffix(strings.Trim(name, "[]"), ".")
		if _, err := netip.ParseAddr(name); err != nil && (name == "" || strings.ContainsAny(name, ".:")) {
			writeError(w, http.StatusMisdirectedRequest, "the conductor does not answer to that host name")
			return
		}
		gated.ServeHTTP(w, r)
	})
}
