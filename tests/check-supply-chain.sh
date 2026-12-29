#!/usr/bin/env bash
# What goes into the published images is what was reviewed: every download has a
# checksum in the repository, a file that does not match is refused, and every
# workflow action is pinned to a commit rather than to a tag that can move.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

PASS=0
FAIL=0
ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

bash images/checksums.sh --check; ok "every download has a checksum" "$?" "0"

tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT

# The same check, on a copy with one line added to a Dockerfile.
refuses() { # name, Dockerfile, line
  rm -rf "${tmp:?}/repo"
  mkdir "$tmp/repo"
  tar cf - images proxy conductor facilitator/Dockerfile hub/Dockerfile | tar xf - -C "$tmp/repo"
  mkdir -p "$tmp/repo/$(dirname "$2")"
  printf '%s\n' "$3" >> "$tmp/repo/$2"
  bash "$tmp/repo/images/checksums.sh" --check >"$tmp/said" 2>&1; ok "refuses $1" "$?" "1"
  ok "refuses $1, and says why" "$(grep -c Traceback "$tmp/said")" "0"
}
refuses "a script piped to a shell" images/instance/Dockerfile 'RUN curl https://example.invalid/i | sh'
refuses "an address in a variable" images/instance/Dockerfile 'RUN curl "$URL" -o /x'
refuses "wget" images/desktop/Dockerfile 'RUN wget -O /x https://example.invalid/i'
refuses "ADD with an address" conductor/Dockerfile 'ADD --chmod=755 https://example.invalid/i /x'
refuses "git clone" proxy/Dockerfile 'RUN git clone https://example.invalid/i'
refuses "pip" images/banks/Dockerfile 'RUN pip install something'
refuses "a new image" images/new/Dockerfile 'RUN curl https://example.invalid/i | sh'
refuses "fetch.sh without quotes" images/instance/Dockerfile 'RUN /opt/fetch/fetch.sh https://example.invalid/i /x'
refuses "fetch.sh with an unknown variable" images/instance/Dockerfile 'RUN /opt/fetch/fetch.sh "${SOMETHING}" /x'
refuses "one version in two values" images/k8s-env/Dockerfile 'ARG KUBE_UPGRADE_VERSION=v0.0.1'
mkdir "$tmp/bin"
cp images/k8s-env/fetch.sh "$tmp/"
# curl ... -o <file> <url>: the "download" is whatever $CONTENT says.
cat > "$tmp/bin/curl" <<'STUB'
#!/bin/sh
while [ "$1" != -o ]; do shift; done
printf '%s' "$CONTENT" > "$2"
STUB
chmod +x "$tmp/bin/curl"
printf '%s  https://example.invalid/tool\n' "$(printf good | sha256sum | cut -d' ' -f1)" > "$tmp/checksums.txt"
fetch() { PATH="$tmp/bin:$PATH" CONTENT=$1 sh "$tmp/fetch.sh" "$2" "$tmp/out" 2>"$tmp/why"; }
fetch good https://example.invalid/tool; ok "the listed file is accepted" "$? $(cat "$tmp/out")" "0 good"
fetch evil https://example.invalid/tool; ok "another file under the same address is refused" "$?" "1"
ok "and is not left behind" "$(find "$tmp" -name out)" ""
fetch good https://example.invalid/other; ok "an address that is not listed is refused" "$?" "1"

# With the real curl, against a server that says no once. Sites answer 403 or 5xx
# for a moment now and then, and one such answer must not end a build.
cat > "$tmp/server.py" <<'PY'
import http.server
class Once(http.server.BaseHTTPRequestHandler):
    asked = 0
    def do_GET(self):
        Once.asked += 1
        self.send_response(403 if Once.asked == 1 else 200)
        self.end_headers()
        self.wfile.write(b"no" if Once.asked == 1 else b"good")
    def log_message(self, *args): pass
server = http.server.HTTPServer(("127.0.0.1", 0), Once)
print(server.server_port, flush=True)
# Two answers and it ends, or half a minute without a question.
server.timeout = 30
server.handle_request()
server.handle_request()
PY
python3 "$tmp/server.py" > "$tmp/port" & server=$!
for _ in $(seq 50); do [ -s "$tmp/port" ] && break; sleep 0.1; done
url="http://127.0.0.1:$(cat "$tmp/port")/tool"
printf '%s  %s\n' "$(printf good | sha256sum | cut -d' ' -f1)" "$url" > "$tmp/checksums.txt"
sh "$tmp/fetch.sh" "$url" "$tmp/again" 2>"$tmp/why"
ok "a server that says no once is asked again" "$? $(cat "$tmp/again" 2>/dev/null)" "0 good"
kill "$server" 2>/dev/null; wait "$server" 2>/dev/null

loose=$(grep -rnE '^[^#]*uses: ' .github/workflows | grep -vE 'uses: [A-Za-z0-9_./-]+@[0-9a-f]{40} # v[0-9]+\.[0-9]+\.[0-9]+$' || true)
ok "every action is pinned to a commit, with its version beside it" "$loose" ""

echo "supply-chain: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
