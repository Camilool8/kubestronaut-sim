#!/usr/bin/env bash
# How a release names its images: the version first, `latest` last, and as few
# requests as possible, because Docker Hub counts every manifest that is read.
# Runs the real .github/scripts/image-tags.py against a small registry.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$PWD

PASS=0
FAIL=0
ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

tmp=$(mktemp -d) || exit 1
server=""
trap '[ -z "$server" ] || kill "$server" 2>/dev/null; rm -rf "${tmp:?}"' EXIT

cat > "$tmp/registry.py" <<'PY'
import base64, hashlib, http.server, json, os, re, sys
d = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def answer(self, code, raw=b"", **headers):
        self.send_response(code)
        for k, v in headers.items(): self.send_header(k.replace("_", "-"), v)
        self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def file(self, name, tag): return os.path.join(d, f"{name}@{tag}")
    def note(self, text):
        with open(os.path.join(d, "log"), "a") as f: f.write(text + "\n")
    def parts(self): return re.fullmatch(r"/v2/cjoga/kubestronaut-sim-([a-z0-9-]+)/manifests/(.+)", self.path).groups()
    def do_GET(self):
        if self.path == "/elsewhere":
            self.note("sent elsewhere " + str(self.headers["Authorization"])); return self.answer(404)
        if self.path.startswith("/token"):
            who = base64.b64decode(self.headers["Authorization"].split()[1]).decode()
            if who != "user:secret": return self.answer(401)
            return self.answer(200, json.dumps({"token": "t-" + re.search(r"sim-([a-z0-9-]+)", self.path)[1]}).encode())
        name, tag = self.parts()
        if self.headers["Authorization"] != "Bearer t-" + name: return self.answer(401)
        self.note(f"read {name}:{tag}")
        if os.path.exists(os.path.join(d, "away")):
            self.send_response(307); self.send_header("Location", f"http://localhost:{s.server_address[1]}/elsewhere"); self.send_header("Content-Length", "0"); self.end_headers(); return
        if os.path.exists(os.path.join(d, "limit")): return self.answer(429, b"toomanyrequests")
        if not os.path.exists(self.file(name, tag)): return self.answer(404)
        raw = open(self.file(name, tag), "rb").read()
        if os.path.exists(os.path.join(d, "cut")):
            os.remove(os.path.join(d, "cut"))
            self.send_response(200); self.send_header("Content-Length", str(len(raw) + 9)); self.end_headers(); self.wfile.write(raw); return
        self.answer(200, raw, Content_Type=json.loads(raw)["mediaType"])
    def do_PUT(self):
        name, tag = self.parts()
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        if self.headers["Authorization"] != "Bearer t-" + name: return self.answer(401)
        if self.headers["Content-Type"] != json.loads(raw)["mediaType"]: return self.answer(400)
        if os.path.exists(os.path.join(d, "hiccup")):
            os.remove(os.path.join(d, "hiccup")); return self.answer(503, b"try again")
        self.note(f"name {name}:{tag}")
        open(self.file(name, tag), "wb").write(raw)
        self.answer(201, Docker_Content_Digest="sha256:" + hashlib.sha256(raw).hexdigest())
s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
open(os.path.join(d, "port"), "w").write(str(s.server_address[1]))
s.serve_forever()
PY
mkdir "$tmp/reg"
python3 "$tmp/registry.py" "$tmp/reg" & server=$!
while [ ! -s "$tmp/reg/port" ]; do sleep 0.05; done

index() { # image tag arch...
  local file="$tmp/reg/$1@$2" list="" a; shift 2
  for a in "$@"; do list="$list${list:+, }{\"digest\": \"sha256:$a\", \"platform\": {\"architecture\": \"$a\"}}"; done
  # The spacing is part of the content: another digest if it is written again.
  printf '{ "mediaType":"application/vnd.oci.image.index.v1+json",\n  "manifests":[%s] }' "$list" > "$file"
}
run() {
  ( cd "$tmp/work" && REGISTRY="http://127.0.0.1:$(cat "$tmp/reg/port")" AUTH="http://127.0.0.1:$(cat "$tmp/reg/port")/token" \
      RETRY_SECONDS=0 DOCKERHUB_USERNAME=user DOCKERHUB_TOKEN=${TOKEN:-secret} VERSION=v2.0.0 \
      BUILT='["hub"]' REUSE='[{"image":"desktop","from":"v1.9.0"},{"image":"k8s-env","from":"v1.8.0"}]' \
      python3 "$root/.github/scripts/image-tags.py" "$@" 2>&1 )
}
fresh() {
  rm -rf "${tmp:?}/work"; mkdir "$tmp/work"
  find "$tmp/reg" -type f ! -name port -delete; : > "$tmp/reg/log"
  index hub v2.0.0-index amd64 arm64 unknown; index desktop v1.9.0 amd64 arm64; index k8s-env v1.8.0 arm64 amd64
}
same() { if cmp -s "$tmp/reg/$1" "$tmp/reg/$2"; then echo same; else echo different; fi; }

fresh; index k8s-env v1.8.0 amd64
out=$(run built); ok "listing what was built succeeds" "$?" 0
sum=$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest())' "$tmp/reg/hub@v2.0.0-index")
ok "it is listed for signing, and only that" "$(cat "$tmp/work/built.txt")" "$sum  docker.io/cjoga/kubestronaut-sim-hub"
ok "before anything about the others can fail" "$(cat "$tmp/reg/log")" "read hub:v2.0.0-index"

ok "and the version does not exist until it is signed" "$(find "$tmp/reg" -name '*v2.0.0' | wc -l | tr -d ' ')" 0

fresh; touch "$tmp/reg/cut"
out=$(run built); ok "an answer cut short is asked for again" "$?" 0

fresh; run built >/dev/null
out=$(run version); ok "naming the version succeeds" "$?" 0
ok "what was signed gets it" "$(same hub@v2.0.0-index hub@v2.0.0)" same
ok "what was carried over gets it, unchanged" "$(same desktop@v1.9.0 desktop@v2.0.0) $(same k8s-env@v1.8.0 k8s-env@v2.0.0)" "same same"
ok "latest is not touched yet" "$(find "$tmp/reg" -name '*latest' | wc -l | tr -d ' ')" 0
ok "each image is read once" "$(grep -c read "$tmp/reg/log")" 3
touch "$tmp/reg/hiccup"
out=$(run latest); ok "moving latest gets over a short failure" "$?" 0
ok "latest is the version" "$(same hub@latest hub@v2.0.0) $(same desktop@latest desktop@v2.0.0) $(same k8s-env@latest k8s-env@v2.0.0)" "same same same"
ok "and nothing is read again for it" "$(grep -c read "$tmp/reg/log")" 3

fresh; index k8s-env v1.8.0 amd64; run built >/dev/null
out=$(run version); ok "an image without arm64 stops the release" "$?" 1
case "$out" in *"k8s-env:v1.8.0 has no arm64 image"*) ok "and it says which" 1 1 ;; *) ok "and it says which" "$out" "" ;; esac
ok "before any tag is given" "$(grep -c name "$tmp/reg/log")" 0
out=$(run latest); ok "and latest does not move to a part of it" "$?" 1

fresh; touch "$tmp/reg/limit"
out=$(run built); ok "a registry that refuses stops the release" "$?" 1
case "$out" in *429*toomanyrequests*) ok "with what it said" 1 1 ;; *) ok "with what it said" "$out" "" ;; esac

fresh; touch "$tmp/reg/away"
out=$(run built); ok "a registry that points elsewhere stops the release" "$?" 1
ok "and nobody else gets the login" "$(grep -c elsewhere "$tmp/reg/log")" 0

fresh
out=$(TOKEN=wrong run built); ok "a wrong password stops the release" "$?" 1
case "$out" in *secret*|*wrong*) ok "the password is never printed" "$out" "" ;; *) ok "the password is never printed" 1 1 ;; esac

echo "image-tags: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
