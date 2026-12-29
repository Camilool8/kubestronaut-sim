package api

import (
	"net/http"
	"strings"

	"kubestronaut-sim/hub/internal/web"
)

func (s *Server) wantsShell(r *http.Request) bool {
	if s.UI == nil {
		return false
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return false
	}

	if strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		return false
	}
	return !strings.HasPrefix(r.URL.Path, "/api/") && !strings.HasPrefix(r.URL.Path, "/hub/")
}

func (s *Server) serveShell(w http.ResponseWriter, r *http.Request) {
	s.shellOnce.Do(func() { s.shell = web.Handler(s.UI) })
	s.shell.ServeHTTP(w, r)
}
