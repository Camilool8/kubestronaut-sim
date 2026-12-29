package web

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
)

var (
	script = strings.Repeat("console.log('kubestronaut');\n", 200)
	page   = "<!doctype html><script>var a = 1;</script><div id=root></div>" + strings.Repeat("<!-- pad -->", 50)
)

func shell() http.Handler {
	return Handler(fstest.MapFS{
		"index.html":           {Data: []byte(page)},
		"favicon.svg":          {Data: []byte(strings.Repeat("<svg/>", 100))},
		"assets/app-abc123.js": {Data: []byte(script)},
		"assets/font-d4.woff2": {Data: []byte(strings.Repeat("wOF2", 100))},
	})
}

func get(t *testing.T, method, path string, headers ...string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	for i := 0; i < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	rec := httptest.NewRecorder()
	shell().ServeHTTP(rec, req)
	return rec
}

func gunzip(t *testing.T, b []byte) string {
	t.Helper()
	zr, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		t.Fatalf("not gzip: %v", err)
	}
	out, err := io.ReadAll(zr)
	if err != nil {
		t.Fatal(err)
	}
	return string(out)
}

func TestCompressesForClientsThatAccept(t *testing.T) {
	for _, accept := range []string{"gzip", "br, gzip;q=0.5", "*"} {
		rec := get(t, "GET", "/assets/app-abc123.js", "Accept-Encoding", accept)
		h := rec.Header()
		if rec.Code != 200 || h.Get("Content-Encoding") != "gzip" {
			t.Fatalf("%q: %d, encoding %q", accept, rec.Code, h.Get("Content-Encoding"))
		}
		if got := h.Get("Content-Length"); got != strconv.Itoa(rec.Body.Len()) {
			t.Errorf("%q: Content-Length %q for %d bytes", accept, got, rec.Body.Len())
		}
		if h.Get("Content-Type") != "text/javascript; charset=utf-8" || h.Get("Vary") != "Accept-Encoding" {
			t.Errorf("%q: type %q, vary %q", accept, h.Get("Content-Type"), h.Get("Vary"))
		}
		if gunzip(t, rec.Body.Bytes()) != script {
			t.Errorf("%q: body does not round trip", accept)
		}
	}
}

func TestSendsPlainWhenGzipIsNotWanted(t *testing.T) {
	for _, accept := range []string{"", "br", "gzip;q=0", "gzip; q=0.000, *", "*;q=0"} {
		rec := get(t, "GET", "/assets/app-abc123.js", "Accept-Encoding", accept)
		if rec.Header().Get("Content-Encoding") != "" || rec.Body.String() != script {
			t.Errorf("%q: compressed", accept)
		}
		if rec.Header().Get("Vary") != "Accept-Encoding" {
			t.Errorf("%q: a cache must still be told the answer varies", accept)
		}
	}
	rec := get(t, "GET", "/assets/font-d4.woff2", "Accept-Encoding", "gzip")
	if rec.Header().Get("Content-Encoding") != "" || rec.Header().Get("Content-Type") != "font/woff2" {
		t.Errorf("woff2: encoding %q, type %q", rec.Header().Get("Content-Encoding"), rec.Header().Get("Content-Type"))
	}
}

func TestCaching(t *testing.T) {
	asset := get(t, "GET", "/assets/app-abc123.js")
	if got := asset.Header().Get("Cache-Control"); got != "public, max-age=31536000, immutable" {
		t.Errorf("asset Cache-Control = %q", got)
	}
	// A missing asset gets the shell, which must never be cached as that asset.
	for _, path := range []string{"/", "/index.html", "/favicon.svg", "/exams", "/assets"} {
		rec := get(t, "GET", path, "Accept-Encoding", "gzip")
		etag := rec.Header().Get("ETag")
		if rec.Code != 200 || rec.Header().Get("Cache-Control") != "no-cache" || etag == "" {
			t.Errorf("%s: %d, Cache-Control %q, ETag %q", path, rec.Code, rec.Header().Get("Cache-Control"), etag)
			continue
		}
		again := get(t, "GET", path, "Accept-Encoding", "gzip", "If-None-Match", etag)
		if again.Code != 304 || again.Body.Len() != 0 {
			t.Errorf("%s: revalidation = %d with %d bytes", path, again.Code, again.Body.Len())
		}
	}
	if get(t, "GET", "/").Header().Get("ETag") == get(t, "GET", "/", "Accept-Encoding", "gzip").Header().Get("ETag") {
		t.Error("the two encodings share a strong ETag")
	}
}

func TestHeadAndRange(t *testing.T) {
	full := get(t, "GET", "/assets/app-abc123.js", "Accept-Encoding", "gzip")
	head := get(t, "HEAD", "/assets/app-abc123.js", "Accept-Encoding", "gzip")
	if head.Body.Len() != 0 || head.Header().Get("Content-Length") != full.Header().Get("Content-Length") ||
		head.Header().Get("Content-Encoding") != "gzip" {
		t.Errorf("HEAD: %d body bytes, headers %v", head.Body.Len(), head.Header())
	}
	part := get(t, "GET", "/assets/app-abc123.js", "Accept-Encoding", "gzip", "Range", "bytes=0-9")
	if part.Code != 206 || part.Header().Get("Content-Encoding") != "" || part.Body.String() != script[:10] {
		t.Errorf("Range: %d, encoding %q, body %q", part.Code, part.Header().Get("Content-Encoding"), part.Body)
	}
}

func TestSecurityHeaders(t *testing.T) {
	for _, path := range []string{"/", "/assets/app-abc123.js"} {
		h := get(t, "GET", path).Header()
		if h.Get("X-Content-Type-Options") != "nosniff" || h.Get("Referrer-Policy") != "no-referrer" {
			t.Errorf("%s: %v", path, h)
		}
		csp := h.Get("Content-Security-Policy")
		for _, want := range []string{
			"default-src 'self'", "frame-ancestors 'self'", "object-src 'none'",
			// sha256 of the inline theme script, `var a = 1;`
			"script-src 'self' 'sha256-",
		} {
			if !strings.Contains(csp, want) {
				t.Errorf("%s: CSP %q lacks %q", path, csp, want)
			}
		}
		if strings.Contains(csp, "unsafe-eval") || strings.Contains(csp, "script-src 'self' 'unsafe-inline'") {
			t.Errorf("%s: CSP %q allows any script", path, csp)
		}
	}
}

// The shell in place of a chunk an upgrade removed would be parsed as script.
func TestMissingAssetIsNotFound(t *testing.T) {
	for _, path := range []string{"/assets/gone-1.js", "/assets/gone-1.css", "/assets/"} {
		rec := get(t, "GET", path, "Accept-Encoding", "gzip")
		if rec.Code != 404 || strings.Contains(rec.Body.String(), "<div id=root>") {
			t.Errorf("%s = %d %q, want 404", path, rec.Code, rec.Body)
		}
		if got := rec.Header().Get("Cache-Control"); strings.Contains(got, "immutable") {
			t.Errorf("%s: a miss is cached as %q", path, got)
		}
	}
}

// A failed precondition has no body, so a length set for the file would be a lie.
func TestPreconditionsDoNotPromiseABody(t *testing.T) {
	for _, header := range [][2]string{{"If-Match", `"nope"`}, {"If-Unmodified-Since", "Thu, 01 Jan 1970 00:00:00 GMT"}} {
		rec := get(t, "GET", "/assets/app-abc123.js", "Accept-Encoding", "gzip", header[0], header[1])
		length := rec.Header().Get("Content-Length")
		if length != "" && length != strconv.Itoa(rec.Body.Len()) {
			t.Errorf("%s: %d promises %s bytes and sends %d", header[0], rec.Code, length, rec.Body.Len())
		}
	}
}
