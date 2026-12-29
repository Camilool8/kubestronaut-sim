package api

import (
	"log"
	"net/http"
	"net/url"
	"strings"
)

// crossOriginGate refuses a write a page on another origin made, in every auth
// mode. HUB_BASE_URL is trusted, for a proxy in front that rewrites Host.
//
// A WebSocket handshake is a GET that takes keystrokes, so it is checked as a
// write. The Pod cannot do it: the hub rewrites Host on the way there.
func crossOriginGate(h http.Handler, baseURL string) http.Handler {
	protection := http.NewCrossOriginProtection()
	if origin, ok := originOf(baseURL); ok {
		if err := protection.AddTrustedOrigin(origin); err != nil {
			log.Printf("hub: HUB_BASE_URL %q cannot be trusted as an origin: %v", baseURL, err)
		}
	} else if baseURL != "" {
		log.Printf("hub: HUB_BASE_URL %q is not an http or https URL, so only a matching Host is accepted", baseURL)
	}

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

// originOf writes a URL the way a browser writes the Origin header.
func originOf(baseURL string) (string, bool) {
	u, err := url.Parse(baseURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" {
		return "", false
	}
	usual := ":80"
	if u.Scheme == "https" {
		usual = ":443"
	}
	return u.Scheme + "://" + strings.TrimSuffix(strings.ToLower(u.Host), usual), true
}
