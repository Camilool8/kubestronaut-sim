package web

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// This file is kept the same in the facilitator and the hub: the two are
// separate modules that embed and serve the same UI.

var compressible = map[string]string{
	".css":  "text/css; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".js":   "text/javascript; charset=utf-8",
	".json": "application/json",
	".svg":  "image/svg+xml",
}

var inlineScript = regexp.MustCompile(`(?s)<script>(.*?)</script>`)

type asset struct {
	plain, gz   []byte
	ctype, hash string
}

// Handler serves the built UI out of fsys, answering any unknown path outside
// assets/ with index.html. Everything is read and compressed once, here: the files are
// embedded and cannot change while the process runs.
func Handler(fsys fs.FS) http.Handler {
	assets := map[string]asset{}
	fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		data, err := fs.ReadFile(fsys, name)
		if err != nil {
			return nil
		}
		sum := sha256.Sum256(data)
		a := asset{plain: data, hash: hex.EncodeToString(sum[:8])}
		if ctype, ok := compressible[path.Ext(name)]; ok {
			var buf bytes.Buffer
			zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
			zw.Write(data)
			zw.Close()
			a.ctype, a.gz = ctype, buf.Bytes()
		} else if path.Ext(name) == ".woff2" {
			a.ctype = "font/woff2"
		}
		assets[name] = a
		return nil
	})
	policy := contentPolicy(assets["index.html"].plain)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		a, ok := assets[name]
		if !ok {
			// A chunk an upgrade removed must fail, not arrive as HTML.
			if strings.HasPrefix(name, "assets/") {
				http.NotFound(w, r)
				return
			}
			name = "index.html"
			if a, ok = assets[name]; !ok {
				http.Error(w, "index.html not found", http.StatusInternalServerError)
				return
			}
		}

		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", policy)

		// The build puts a content hash in every name under assets/.
		if strings.HasPrefix(name, "assets/") {
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			h.Set("Cache-Control", "no-cache")
		}
		if a.ctype != "" {
			h.Set("Content-Type", a.ctype)
		}

		body, etag := a.plain, a.hash
		if a.gz != nil {
			h.Set("Vary", "Accept-Encoding")
			// A range is a slice of the file, so it is served uncompressed.
			if r.Header.Get("Range") == "" && acceptsGzip(r.Header.Get("Accept-Encoding")) {
				body, etag = a.gz, etag+"-gz"
				h.Set("Content-Encoding", "gzip")
				// ServeContent leaves the length out of an encoded answer. It
				// may also answer a precondition with no body at all.
				if r.Header.Get("If-Match") == "" && r.Header.Get("If-Unmodified-Since") == "" {
					h.Set("Content-Length", strconv.Itoa(len(body)))
				}
			}
		}
		h.Set("ETag", `"`+etag+`"`)
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(body))
	})
}

func acceptsGzip(header string) bool {
	any := false
	for _, part := range strings.Split(header, ",") {
		coding, params, _ := strings.Cut(part, ";")
		q := 1.0
		if v, ok := strings.CutPrefix(strings.TrimSpace(params), "q="); ok {
			q, _ = strconv.ParseFloat(v, 64)
		}
		switch strings.ToLower(strings.TrimSpace(coding)) {
		case "gzip":
			return q > 0
		case "*":
			any = q > 0
		}
	}
	return any
}

// contentPolicy lets the UI load only what it ships. React and noVNC set
// style attributes, noVNC draws its cursor and tiles from data and blob
// URLs, and the inline theme script in index.html is allowed by its hash.
func contentPolicy(index []byte) string {
	scripts := "script-src 'self'"
	for _, m := range inlineScript.FindAllSubmatch(index, -1) {
		sum := sha256.Sum256(m[1])
		scripts += " 'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
	}
	return "default-src 'self'; " + scripts +
		"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:" +
		"; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
}
