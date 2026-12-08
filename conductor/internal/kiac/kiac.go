package kiac

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// Client implements control.Engine by talking to the host-side kiac bridge
// (scripts/kiac-bridge.py), because kiac and apple/container are macOS binaries
// that cannot execute from inside a Linux container.
type Client struct {
	URL           string
	URLFile       string
	Token         string
	TokenFile     string
	HTTP          *http.Client
}

// New creates a Client configured from explicit values or shared runtime files.
func New(bridgeURL, urlFile, token, tokenFile string) *Client {
	return &Client{
		URL:       strings.TrimRight(bridgeURL, "/"),
		URLFile:   urlFile,
		Token:     token,
		TokenFile: tokenFile,
		HTTP:      &http.Client{},
	}
}

// CanRestart reports true so reset and bank switching work in kiac mode.
func (c *Client) CanRestart() bool { return true }

func (c *Client) baseURL() (string, error) {
	if c.URL != "" {
		return c.URL, nil
	}
	if c.URLFile != "" {
		raw, err := os.ReadFile(c.URLFile)
		if err != nil {
			return "", fmt.Errorf("kiac: read bridge url %s: %w", c.URLFile, err)
		}
		u := strings.TrimRight(strings.TrimSpace(string(raw)), "/")
		if u != "" {
			return u, nil
		}
	}
	return "", fmt.Errorf("kiac: bridge URL is not configured")
}

func (c *Client) bearerToken() (string, error) {
	if c.Token != "" {
		return c.Token, nil
	}
	if c.TokenFile != "" {
		raw, err := os.ReadFile(c.TokenFile)
		if err != nil {
			return "", fmt.Errorf("kiac: read bridge token %s: %w", c.TokenFile, err)
		}
		tok := strings.TrimSpace(string(raw))
		if tok != "" {
			return tok, nil
		}
	}
	return "", fmt.Errorf("kiac: bridge token is not configured")
}

func (c *Client) do(ctx context.Context, method, path string, body any) (*http.Response, error) {
	base, err := c.baseURL()
	if err != nil {
		return nil, err
	}
	tok, err := c.bearerToken()
	if err != nil {
		return nil, err
	}
	var r io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		r = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, base+path, r)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		defer resp.Body.Close()
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		var apiErr struct {
			Error string `json:"error"`
		}
		msg := strings.TrimSpace(string(raw))
		if json.Unmarshal(raw, &apiErr) == nil && apiErr.Error != "" {
			msg = apiErr.Error
		}
		return nil, fmt.Errorf("%s %s: %d: %s", method, path, resp.StatusCode, msg)
	}
	return resp, nil
}

// FindContainer resolves a logical service name (e.g. instance-1, k8s-env) to its
// running apple/container ID via the host bridge.
func (c *Client) FindContainer(ctx context.Context, project, service string) (string, error) {
	q := url.Values{}
	q.Set("project", project)
	q.Set("service", service)
	resp, err := c.do(ctx, http.MethodGet, "/v1/containers/find?"+q.Encode(), nil)
	if err != nil {
		return "", fmt.Errorf("kiac: find %s/%s: %w", project, service, err)
	}
	defer resp.Body.Close()
	var out struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", fmt.Errorf("kiac: decode find response: %w", err)
	}
	if out.ID == "" {
		return "", fmt.Errorf("kiac: no running container for service %q", service)
	}
	return out.ID, nil
}

// Exec runs cmd inside containerID via the host bridge, streaming NDJSON output lines.
func (c *Client) Exec(ctx context.Context, containerID string, cmd []string, onLine func(string)) (int, string, error) {
	resp, err := c.do(ctx, http.MethodPost, "/v1/containers/"+url.PathEscape(containerID)+"/exec", map[string]any{
		"cmd": cmd,
	})
	if err != nil {
		return 0, "", fmt.Errorf("kiac: exec: %w", err)
	}
	defer resp.Body.Close()

	scanner := bufio.NewScanner(resp.Body)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	var finalExit int
	var finalOut string
	var gotResult bool
	var lines []string
	for scanner.Scan() {
		raw := strings.TrimSpace(scanner.Text())
		if raw == "" {
			continue
		}
		var evt struct {
			Line     *string `json:"line"`
			ExitCode *int    `json:"exitCode"`
			Output   *string `json:"output"`
			Error    *string `json:"error"`
		}
		if err := json.Unmarshal([]byte(raw), &evt); err != nil {
			continue
		}
		if evt.Line != nil {
			lines = append(lines, *evt.Line)
			if onLine != nil {
				if trimmed := strings.TrimSpace(*evt.Line); trimmed != "" {
					onLine(trimmed)
				}
			}
		}
		if evt.Error != nil && *evt.Error != "" {
			return 0, strings.Join(lines, "\n"), fmt.Errorf("kiac: bridge exec: %s", *evt.Error)
		}
		if evt.ExitCode != nil {
			finalExit = *evt.ExitCode
			gotResult = true
			if evt.Output != nil {
				finalOut = *evt.Output
			}
		}
	}
	if err := scanner.Err(); err != nil {
		return 0, strings.Join(lines, "\n"), fmt.Errorf("kiac: read exec stream: %w", err)
	}
	if !gotResult {
		return 0, strings.Join(lines, "\n"), fmt.Errorf("kiac: exec stream ended without exitCode")
	}
	if finalOut == "" && len(lines) > 0 {
		finalOut = strings.Join(lines, "\n")
	}
	return finalExit, finalOut, nil
}

// Restart restarts containerID via the host bridge.
func (c *Client) Restart(ctx context.Context, containerID string, timeoutSec int) error {
	resp, err := c.do(ctx, http.MethodPost, "/v1/containers/"+url.PathEscape(containerID)+"/restart", map[string]any{
		"timeoutSec": timeoutSec,
	})
	if err != nil {
		return fmt.Errorf("kiac: restart: %w", err)
	}
	io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
	return nil
}
