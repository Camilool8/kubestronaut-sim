package kiac

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestClientFindExecRestart(t *testing.T) {
	var authSeen string
	var restartCalled bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authSeen = r.Header.Get("Authorization")
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/v1/containers/find":
			svc := r.URL.Query().Get("service")
			json.NewEncoder(w).Encode(map[string]string{"id": "sim-" + svc})
		case r.Method == http.MethodPost && r.URL.Path == "/v1/containers/sim-k8s-env/exec":
			w.Header().Set("Content-Type", "application/x-ndjson")
			fmt.Fprintln(w, `{"line":"hello"}`)
			fmt.Fprintln(w, `{"line":"world"}`)
			fmt.Fprintln(w, `{"exitCode":0,"output":"hello\nworld\n"}`)
		case r.Method == http.MethodPost && r.URL.Path == "/v1/containers/sim-instance-1/restart":
			restartCalled = true
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	dir := t.TempDir()
	urlFile := filepath.Join(dir, "bridge-url")
	tokFile := filepath.Join(dir, "bridge-token")
	if err := os.WriteFile(urlFile, []byte(srv.URL+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(tokFile, []byte("secret-tok\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	c := New("", urlFile, "", tokFile)
	if !c.CanRestart() {
		t.Fatal("CanRestart() = false, want true")
	}

	ctx := context.Background()
	id, err := c.FindContainer(ctx, "kubestronaut-sim", "k8s-env")
	if err != nil {
		t.Fatalf("FindContainer: %v", err)
	}
	if id != "sim-k8s-env" {
		t.Fatalf("id = %q, want sim-k8s-env", id)
	}
	if authSeen != "Bearer secret-tok" {
		t.Fatalf("auth = %q, want Bearer secret-tok", authSeen)
	}

	var lines []string
	code, out, err := c.Exec(ctx, id, []string{"echo", "hi"}, func(l string) {
		lines = append(lines, l)
	})
	if err != nil {
		t.Fatalf("Exec: %v", err)
	}
	if code != 0 {
		t.Fatalf("code = %d, want 0", code)
	}
	if strings.Join(lines, ",") != "hello,world" {
		t.Fatalf("lines = %v, want [hello world]", lines)
	}
	if !strings.Contains(out, "world") {
		t.Fatalf("out = %q, want world", out)
	}

	if err := c.Restart(ctx, "sim-instance-1", 10); err != nil {
		t.Fatalf("Restart: %v", err)
	}
	if !restartCalled {
		t.Fatal("restart was not called")
	}
}
