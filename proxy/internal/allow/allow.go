package allow

import (
	"net"
	"strings"
)

const DefaultDomains = "kubernetes.io,helm.sh,code.jquery.com," +
	"fonts.googleapis.com,fonts.gstatic.com,algolia.net,algolianet.com"

type List struct{ domains []string }

func New(commaSeparated string) *List {
	l := &List{}
	for _, d := range strings.Split(commaSeparated, ",") {
		d = strings.ToLower(strings.Trim(strings.TrimSpace(d), "."))
		if d != "" {
			l.domains = append(l.domains, d)
		}
	}
	return l
}

// plainName keeps out every other way to write an address. An IPv6 zone is one:
// in "::ffff:192.0.2.1%.kubernetes.io" the dialer uses only what is before the %.
// Letters outside ASCII are another: some become ASCII in lower case, while the
// dialer looks up the name as it was written.
func plainName(host string) bool {
	for _, r := range host {
		if (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') && (r < '0' || r > '9') && r != '.' && r != '-' {
			return false
		}
	}
	return host != ""
}

func (l *List) Host(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	if !plainName(host) {
		return false
	}
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	for _, d := range l.domains {
		if host == d || strings.HasSuffix(host, "."+d) {
			return true
		}
	}
	return false
}
