package api

import (
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
)

const hostRefusal = "This server does not answer to that host name. " +
	"To use it, list the name in SIM_ALLOWED_HOSTS and restart the facilitator."

// AllowedHosts is the extra names SIM_ALLOWED_HOSTS lists.
type AllowedHosts struct{ names []string }

// ParseAllowedHosts reads the comma separated list; "*." matches subdomains.
func ParseAllowedHosts(list string) AllowedHosts {
	var hosts AllowedHosts
	for _, entry := range strings.Split(list, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		name, ok := hostName(entry)
		if !ok || strings.ContainsAny(entry, "/@ \t") {
			log.Printf("facilitator: SIM_ALLOWED_HOSTS: ignoring %q, which is not a host name (no scheme, path or spaces)", entry)
			continue
		}
		hosts.names = append(hosts.names, name)
	}
	return hosts
}

func (a AllowedHosts) lists(name string) bool {
	for _, entry := range a.names {
		if name == entry {
			return true
		}
		if suffix, ok := strings.CutPrefix(entry, "*"); ok && strings.HasPrefix(suffix, ".") &&
			len(name) > len(suffix) && strings.HasSuffix(name, suffix) {
			return true
		}
	}
	return false
}

// listsOrigin reports whether an Origin header names one of the listed hosts.
func (a AllowedHosts) listsOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	name, ok := hostName(u.Host)
	return ok && a.lists(name)
}

// HostGate stops DNS rebinding: a hostile site that re-points its own name at
// this machine is same-origin to the browser, so only the name gives it away.
// IP literals and names public DNS cannot hand out are allowed; anything else
// has to be listed.
func HostGate(h http.Handler, listed AllowedHosts) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// HTTP/1.0 may omit Host, and no browser speaks it.
		if (r.Host == "" && !r.ProtoAtLeast(1, 1)) || hostAllowed(r.Host, listed) {
			h.ServeHTTP(w, r)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeJSONError(w, http.StatusMisdirectedRequest, hostRefusal)
			return
		}
		http.Error(w, hostRefusal, http.StatusMisdirectedRequest)
	})
}

// hostName is a Host value without its port or trailing dot, lower-cased.
// An IPv6 address keeps its brackets.
func hostName(hostport string) (string, bool) {
	host := hostport
	switch {
	case strings.HasPrefix(host, "["):
		end := strings.IndexByte(host, ']')
		if end < 0 || (end+1 < len(host) && host[end+1] != ':') {
			return "", false
		}
		host = host[:end+1]
	case strings.Contains(host, ":"):
		var err error
		if host, _, err = net.SplitHostPort(host); err != nil {
			return "", false
		}
	}
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	return host, host != ""
}

func hostAllowed(hostport string, listed AllowedHosts) bool {
	name, ok := hostName(hostport)
	if !ok {
		return false
	}
	if inner, ok := strings.CutPrefix(name, "["); ok {
		addr, err := netip.ParseAddr(strings.TrimSuffix(inner, "]"))
		return err == nil && addr.Is6()
	}
	if _, err := netip.ParseAddr(name); err == nil {
		return true
	}
	if strings.ContainsAny(name, "/@[]") {
		return false
	}
	if !strings.Contains(name, ".") || strings.HasSuffix(name, ".localhost") || strings.HasSuffix(name, ".local") {
		return true
	}
	return listed.lists(name)
}
