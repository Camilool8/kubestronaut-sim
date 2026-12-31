#!/usr/bin/env bash
# What `up`, `open` and `update` do, on both launchers. Each row runs the real
# launcher in a throwaway copy of the project, against a stub `docker` and a
# small server that answers like the simulator, so nothing is downloaded,
# built or started.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

# Each launcher in its own process, side by side.
psh=${PSH:-}
[ -n "$psh" ] || for candidate in pwsh powershell; do
  if command -v "$candidate" >/dev/null 2>&1; then psh=$candidate; break; fi
done
if [ -z "$psh" ] && [ -n "${PWSH_REQUIRED:-}" ]; then
  echo "check-launcher: PWSH_REQUIRED is set and there is no PowerShell on PATH" >&2
  exit 1
fi
if [ -z "${ONLY:-}" ]; then
  rc=0
  ps_run=""
  if [ -n "$psh" ]; then ONLY=sim.ps1 bash tests/check-launcher.sh & ps_run=$!; fi
  ONLY=sim bash tests/check-launcher.sh || rc=1
  if [ -n "$ps_run" ]; then wait "$ps_run" || rc=1
  else echo "check-launcher: no PowerShell on PATH, so sim.ps1 was NOT checked. CI checks it."; fi
  exit "$rc"
fi

PASS=0
FAIL=0
tmp=$(mktemp -d) || exit 1
bin=$tmp/bin
python=$(command -v python3 || command -v python)
# Windows: paths that both bash and the other programs read, and a docker that
# PowerShell can start.
windows=""
if command -v cygpath >/dev/null 2>&1; then windows=1; tmp=$(cygpath -m "$tmp"); fi
server=""
cleanup() { [ -z "$server" ] || kill "$server" 2>/dev/null; rm -rf "${tmp:?}"; }
trap cleanup EXIT

mkdir -p "$tmp/bin" "$tmp/state"
# ------------------------------------------------------------------ the stub
cat > "$tmp/bin/docker" <<'STUB'
#!/bin/sh
echo "$* [SIM_VERSION=${SIM_VERSION:-}]" >> "$T/calls"
is() { [ "$(cat "$T/$1" 2>/dev/null)" = "$2" ]; }
case "$*" in
  "info --format {{.MemTotal}}") is docker down && { echo 0; exit 1; }
    is docker denied && { echo 0; echo "permission denied while trying to connect to the Docker daemon socket" >&2; exit 1; }
    cat "$T/mem" ;;
  "--version") cat "$T/client" 2>/dev/null || echo "Docker version 29.0.0" ;;
  "version --format {{range"*) cat "$T/components" 2>/dev/null ;;
  "run --rm"*) cat "$T/disk" 2>/dev/null || echo 99 ;;
  "image inspect"*) is images here || exit 1
    shift 4; for i in "$@"; do echo "sha256:$i"; done ;;
  "image ls"*) cat "$T/old-images" 2>/dev/null ;;
  "compose ps -a -q --status created facilitator") [ ! -f "$T/created" ] || echo abc123 ;;
  "compose ps -a"*) { [ -f "$T/listening" ] || [ -f "$T/created" ] || is running stopped; } && echo abc123 ;;
  "compose ps"*) is running no || { is running stopped && [ ! -f "$T/listening" ]; } || echo abc123 ;;
  "compose port"*) [ ! -f "$T/listening" ] || echo "127.0.0.1:$(cat "$T/port")" ;;
  "compose pull"*)
    echo "pulling from the registry"
    is pull unpublished && { echo "Error: manifest unknown: manifest unknown" >&2; exit 1; }
    is pull missing && {
      echo 'Error response from daemon: failed to resolve reference "docker.io/cjoga/kubestronaut-sim-desktop:v9.8.7": docker.io/cjoga/kubestronaut-sim-desktop:v9.8.7: not found' >&2; exit 1; }
    is pull nohelper && {
      echo 'error getting credentials - err: exec: "docker-credential-desktop": executable file not found in $PATH' >&2; exit 1; }
    is pull limited && {
      echo " Image cjoga/kubestronaut-sim-hub:$SIM_VERSION Pulling "
      echo ' Image cjoga/kubestronaut-sim-hub: unexpected status from HEAD request: 429 Too Many Requests'
      echo ' Image cjoga/kubestronaut-sim-conductor Interrupted '
      echo 'Error response from daemon: unexpected status from HEAD request: 429 Too Many Requests'; exit 1; } >&2
    is pull full && { echo "write /var/lib/docker: no space left on device" >&2; exit 1; }
    ;;
  "compose build"*) echo "compiling something"; is build broken && { echo "the compiler gave up" >&2; exit 1; } ;;
  "compose start"*) echo " Container simulator-1  Starting" >&2
    is start broken && { echo "Error response from daemon: network not found" >&2; exit 1; }
    is start mute && exit 0
    : > "$T/listen"; while [ ! -f "$T/listening" ]; do sleep 0.1; done ;;
  "compose up"*) is up broken && { echo "driver failed: port is already allocated" >&2; exit 1; }
    : > "$T/listen"; while [ ! -f "$T/listening" ]; do sleep 0.1; done ;;
esac
exit 0
STUB
chmod +x "$tmp/bin/docker"
[ -z "$windows" ] || printf '@set MSYS=noglob\r\n@"%s" "%%~dp0docker" %%*\r\n' "$(cygpath -w "$(command -v bash)")" > "$tmp/bin/docker.cmd"

# Podman answers the same, but for the facts it has other names for.
cat > "$tmp/bin/podman" <<'STUB'
#!/bin/sh
echo "podman $* [COMPOSE_FILE=${COMPOSE_FILE:-}]" >> "$T/calls"
case "$*" in
  "info --format {{.Host.MemTotal}}") exec docker info --format '{{.MemTotal}}' ;;
  "info --format {{.Host.Security.Rootless}}") cat "$T/rootless" 2>/dev/null || echo false ;;
  "compose version --short") cat "$T/provider" 2>/dev/null || echo 5.8.0 ;;
  *) exec docker "$@" ;;
esac
STUB
chmod +x "$tmp/bin/podman"

# Listens once the containers are "started", so the port is free before.
cat > "$tmp/server.py" <<'PY'
import http.server, json, os, sys, threading, time
t, port = sys.argv[1], int(sys.argv[2])
def path(name):
    return os.path.join(t, name)
def read(name, default=""):
    try:
        return open(path(name)).read().strip()
    except OSError:
        return default
def write(name, text):
    with open(path(name), "w") as f:
        f.write(text)
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def answer(self, code, body):
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
    def count(self, name):
        n = int(read(name, "0")); write(name, str(n + 1)); return n
    def do_GET(self):
        if self.path == "/api/boot":
            if self.count("boots") < 1:
                return self.answer(200, {"state": "booting", "label": "Getting ready", "detail": "step 1"})
            if read("boot"):
                return self.answer(200, {"state": "failed", "error": read("boot")})
            return self.answer(200, {"state": "ready" if read("active") else "idle", "label": "Done"})
        if self.path == "/api/catalog":
            return self.answer(200, {"active": read("active")})
        if self.path == "/api/session":
            body = {"state": read("session", "idle")}
            if read("preparing"):
                body["preparing"] = {"ready": read("preparing") == "ready"}
            return self.answer(200, body)
        if self.path == "/api/control/status":
            if self.count("polls") < 1:
                return self.answer(200, {"busy": True, "job": {"id": "job-1", "bank": read("target"), "phases": [
                    {"id": "a", "label": "First part", "state": "done"},
                    {"id": "b", "label": "Recreate Kubernetes cluster", "state": "running", "detail": "Preparing nodes"}]}})
            if read("lost"):
                return self.answer(200, {"busy": False})
            job = {"id": "job-1", "op": "switch"}
            if read("switch"):
                job["error"] = read("switch")
            else:
                write("active", read("target"))
            return self.answer(200, {"busy": False, "lastJob": job})
        self.answer(404, {"error": "no such route"})
    def do_POST(self):
        bank = json.loads(self.rfile.read(int(self.headers["Content-Length"])))["bank"]
        with open(path("calls"), "a") as f:
            f.write("switch to " + bank + "\n")
        # What the page answers while the service behind it is still starting.
        if self.count("posts") < int(read("refuse", "0")):
            self.send_response(502); self.send_header("Content-Length", "0"); self.end_headers(); return
        if read("session") == "running":
            return self.answer(409, {"error": "an exam is running; end it first"})
        if read("target"):
            return self.answer(409, {"error": "another control operation is in flight"})
        write("target", bank)
        self.answer(202, {"job": {"id": "job-1"}})
s = None
while True:
    if s is None and os.path.exists(path("listen")):
        s = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)
        threading.Thread(target=s.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
        write("listening", "")
    if s is not None and os.path.exists(path("stop")):
        s.shutdown(); s.server_close(); s = None
        for n in ("listen", "stop", "listening"):
            if os.path.exists(path(n)): os.remove(path(n))
    time.sleep(0.05)
PY
export T="$tmp/state"
port=$("$python" -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])' | tr -d '\r')
"$python" "$tmp/server.py" "$T" "$port" &
server=$!

# --------------------------------------------------------------- the project
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
runs=0
project=""
new_project() {
  runs=$((runs + 1))
  project="$tmp/project-$runs"
  mkdir -p "$project/deploy/helm/kubestronaut-sim" "$project/conductor"
  cp sim sim.ps1 docker-compose.yaml docker-compose.podman.yaml .gitignore "$project/"
  printf 'version: 9.8.7\nappVersion: "v9.8.7"\n' > "$project/deploy/helm/kubestronaut-sim/Chart.yaml"
  echo one > "$project/conductor/main.go"
  local b
  for b in cka-mock-01 ckad-mock-01 kcna-mock; do
    mkdir -p "$project/banks/$b"
    printf 'metadata:\n  certification: X\n' > "$project/banks/$b/exam.yaml"
  done
  ( cd "$project" && git init -q && git config user.name t && git config user.email t@example.invalid \
      && git add -A && git commit -qm one && git tag v9.8.7 )
}

# --------------------------------------------------------------- one scenario
name=""; out=""; code=0; give_port=""; which_one=""
bad() { echo "FAIL ($which_one, $name): $1"; echo "$out" | sed 's/^/    | /'; sed 's/^/    > /' "$T/calls"; FAIL=$((FAIL+1)); }
good() { PASS=$((PASS+1)); }
exits() { if [ "$code" = "$1" ]; then good; else bad "exit code $code, want $1"; fi; }
says() { case "$out" in *"$1"*) good ;; *) bad "does not say: $1" ;; esac; }
silent() { case "$out" in *"$1"*) bad "says: $1" ;; *) good ;; esac; }
calls() { if grep -qF -- "$1" "$T/calls"; then good; else bad "never ran: $1"; fi; }
never() { if grep -qF -- "$1" "$T/calls"; then bad "ran: $1"; else good; fi; }

begin() { # name, then file=value pairs of the world it runs in
  name=$1; shift
  if [ -f "$T/listening" ]; then : > "$T/stop"; while [ -f "$T/listening" ]; do sleep 0.05; done; fi
  rm -f "${T:?}"/*
  : > "$T/calls"; echo 16000000000 > "$T/mem"; echo "$port" > "$T/port"; give_port=$port
  local pair
  for pair in "$@"; do echo "${pair#*=}" > "$T/${pair%%=*}"; done
  new_project
}
listen() { : > "$T/listen"; while [ ! -f "$T/listening" ]; do sleep 0.05; done; }
launch() {
  local run=(bash ./sim)
  [ "$which_one" = sim ] || run=("$psh" -NoProfile -ExecutionPolicy Bypass -File ./sim.ps1)
  out=$(cd "$project" && PATH="$bin:$PATH" SIM_PORT=$give_port NO_COLOR=1 "${run[@]}" "$@" 2>&1 </dev/null) && code=0 || code=$?
  out=${out//$'\r\n'/$'\n'}
}

scenarios() {
  begin "first run"
  launch up
  exits 0; calls "compose pull [SIM_VERSION=v9.8.7]"; calls "compose up -d --no-build --remove-orphans [SIM_VERSION=v9.8.7]"
  never "compose build"; says "Docker is running"; says "Images for v9.8.7 downloaded"; says "Containers started"
  says "Choose an exam at http://localhost:$port"; silent "pulling from the registry"
  silent $'\033'; silent $'\r'
  if [ -z "$(cd "$project" && git status --porcelain)" ]; then good; else bad "the log is not ignored by git"; fi

  begin "images already here" images=here
  launch up
  exits 0; never "compose pull"; never "compose build"

  begin "release not published yet" pull=unpublished
  launch up
  exits 0; says "not published yet"; calls "compose build [SIM_VERSION=local]"; calls "--no-build --remove-orphans [SIM_VERSION=local]"

  begin "the registry says it another way" pull=missing
  launch up --verbose
  exits 0; calls "compose build [SIM_VERSION=local]"

  begin "a docker program is not found" pull=nohelper
  launch up
  exits 1; says "docker-credential-desktop"; never "compose build"

  begin "asked to build" images=here
  launch up --build
  exits 0; never "compose pull"; calls "compose build [SIM_VERSION=local]"

  begin "changed sources" images=here
  echo two > "$project/conductor/main.go"
  launch up
  exits 0; never "compose pull"; calls "compose build [SIM_VERSION=local]"; says "changes to the images"

  begin "a new file among the sources" images=here
  echo new > "$project/conductor/extra.go"
  launch up
  exits 0; never "compose pull"; calls "compose build [SIM_VERSION=local]"

  begin "a fork without the release's tag" images=here
  echo two > "$project/conductor/main.go"
  ( cd "$project" && git commit -qam two && git tag -d v9.8.7 >/dev/null )
  launch up
  exits 0; never "compose pull"; calls "compose build [SIM_VERSION=local]"

  begin "a clone without tags"
  git clone -q "$project" "$project-origin"
  ( cd "$project" && git tag -d v9.8.7 >/dev/null && git remote add origin "$project-origin" )
  launch up
  exits 0; calls "compose pull [SIM_VERSION=v9.8.7]"; never "compose build"

  begin "git refuses to read the copy" images=here
  echo two > "$project/conductor/main.go"
  export GIT_TEST_ASSUME_DIFFERENT_OWNER=1
  launch up
  unset GIT_TEST_ASSUME_DIFFERENT_OWNER
  exits 0; never "compose pull"; calls "compose build [SIM_VERSION=local]"

  # The fetch may not stop to ask, and may not replace the ssh somebody chose.
  if [ -z "$windows" ]; then
    begin "a tag that has to come over ssh" images=here
    printf '#!/bin/sh\necho "ssh $*" >> "$T/calls"\nexit 1\n' > "$tmp/bin/ssh"
    printf '#!/bin/sh\necho "their own ssh" >> "$T/calls"\nexit 1\n' > "$tmp/bin/theirs"
    chmod +x "$tmp/bin/ssh" "$tmp/bin/theirs"
    ( cd "$project" && git tag -d v9.8.7 >/dev/null && git remote add origin ssh://git@example.invalid/x.git )
    launch up
    exits 0; calls "BatchMode=yes"
    export GIT_SSH="$tmp/bin/theirs"; launch up; unset GIT_SSH
    exits 0; calls "their own ssh"
    rm "${tmp:?}/bin/ssh" "${tmp:?}/bin/theirs"
  fi

  if [ "$which_one" = sim ] && [ -z "$windows" ]; then
    begin "a clone, and no git program"
    mkdir "$T/tools"; ln -s /usr/bin/* /bin/* "$T/tools/" 2>/dev/null
    rm -f "${T:?}/tools/git" "${T:?}/tools/python3"; ln -s "$python" "$T/tools/python3"
    before=$PATH
    # shellcheck disable=SC2123  # the search path is what is tried
    PATH=$T/tools
    launch up
    PATH=$before
    exits 0; calls "compose pull"; never "compose build"
    rm -rf "${T:?}/tools"
  fi

  begin "a ZIP copy inside another repository"
  rm -rf "${project:?}/.git"
  ( cd "$tmp" && git init -q )
  launch up
  exits 0; calls "compose pull"; never "compose build"
  launch update
  exits 1; says "not made with git"
  rm -rf "${tmp:?}/.git"

  begin "disk full" pull=full
  launch up
  exits 1; says "no space left on device"; says "docker system df"; says "last-run.log"; never "compose up"; never "compose build"

  begin "Docker Hub's download limit" pull=limited
  launch up
  exits 1; says "docker login"; says "429 Too Many Requests"; silent "Interrupted"; never "compose build"

  begin "build fails" build=broken
  launch up --build
  exits 1; says "the compiler gave up"; never "compose up"

  begin "containers fail to start" images=here up=broken
  launch up
  exits 1; says "SIM_PORT=8090"

  begin "docker is not running" docker=down
  launch up
  exits 1; says "Docker is not answering"; never "compose"

  begin "not allowed to use docker" docker=denied
  launch up
  exits 1; says "permission denied"; never "compose"

  begin "the port is remembered" images=here
  launch up
  give_port=""
  launch up
  exits 0; says "Choose an exam at http://localhost:$port"

  begin "the port is taken" images=here running=no
  listen
  launch up
  exits 1; says "Port $port is already in use"; never "compose up"

  begin "everything printed when asked" images=here
  launch up --build --verbose
  exits 0; says "compiling something"

  begin "an exam by its short name" images=here
  launch up ckad
  exits 0; calls "switch to ckad-mock-01"; says "Recreate Kubernetes cluster"; says "ckad-mock-01 is ready at http://localhost:$port"

  begin "options before the exam" images=here
  launch up --build CKA
  exits 0; calls "compose build"; calls "switch to cka-mock-01"

  begin "the exam is already loaded" images=here active=ckad-mock-01
  launch up ckad-mock-01
  exits 0; never "switch to"; says "ckad-mock-01 is ready"

  begin "an attempt is in progress" images=here active=ckad-mock-01 session=running
  launch up kcna
  exits 1; says "an exam is running; end it first"; says "An attempt on ckad-mock-01 is in progress"

  begin "started again during an attempt" active=ckad-mock-01 session=running
  listen
  launch up
  exits 0; says "An attempt is in progress"; calls "compose start"; never "compose up"; never "compose pull"
  says "ckad-mock-01 is ready"

  begin "another port during an attempt" active=ckad-mock-01 session=running
  listen
  give_port=1$port; [ ${#give_port} -le 5 ] && [ "$give_port" -le 65535 ] || give_port=$((port - 1))
  launch up
  exits 0; says "An attempt is in progress"; never "compose up"; says "ckad-mock-01 is ready at http://localhost:$port"

  begin "the computer was restarted during an attempt" running=stopped active=ckad-mock-01 session=running
  launch up
  exits 0; says "An attempt is in progress"; calls "compose start"; never "compose up"; never "compose pull"

  begin "stopped, with no attempt" images=here running=stopped active=ckad-mock-01
  launch up
  exits 0; calls "compose up"; silent "An attempt is"

  begin "an attempt that is ready to start" active=ckad-mock-01 preparing=ready
  listen
  launch up
  exits 0; says "An attempt is in progress"; never "compose up"
  launch update
  exits 1; says "attempt is in progress"; never "compose up"
  launch up cka
  exits 1; says "An attempt on ckad-mock-01 is in progress"; never "switch to"

  begin "an attempt that is being prepared" active=ckad-mock-01 preparing=yes
  listen
  launch up
  exits 0; says "An attempt is in progress"; never "compose up"

  begin "stopped containers that do not start" images=here running=stopped start=broken session=running
  launch up
  exits 1; says "nothing is replaced"; says "network not found"; never "compose up"; never "compose pull"
  says "sim"; says " down"
  launch update
  exits 1; says "nothing is replaced"; never "compose up"

  begin "containers that were made and never started" images=here created=yes start=broken
  launch up
  exits 0; calls "compose up"; never "compose start"

  begin "the exam is already being loaded" images=here target=ckad-mock-01
  launch up ckad
  exits 0; says "ckad-mock-01 loaded"

  begin "another exam is being loaded" images=here target=cka-mock-01
  launch up ckad
  exits 1; says "another control operation is in flight"

  begin "the exam is asked for too early" images=here refuse=2
  launch up ckad
  exits 0; calls "switch to ckad-mock-01"; says "ckad-mock-01 loaded"
  if [ "$(cat "$T/active" 2>/dev/null)" = ckad-mock-01 ]; then good; else bad "said loaded, and it is not"; fi

  begin "the job disappears" images=here lost=yes
  launch up ckad
  exits 1; says "interrupted"; silent "is ready"

  begin "loading the exam fails" images=here "switch=the cluster was not created"
  launch up kcna
  exits 1; says "the cluster was not created"

  begin "the environment fails" images=here active=ckad-mock-01 "boot=kind gave up"
  launch up
  exits 1; says "kind gave up"

  begin "little memory" images=here mem=4000000000
  launch up
  exits 0; says "4 GB of memory"
  # The same limit as doctor, or one of them warns and the other does not.
  begin "a little too little memory for CKA" mem=7900000000
  launch up
  exits 0; says "7 GB of memory"

  # What Docker reports is a little under the size it was given.
  begin "doctor: too little memory" mem=3100000000
  launch doctor
  says "RAM to docker     : 3GB   << LOW"
  begin "doctor: enough, but not for CKA" mem=4100000000
  launch doctor
  says "RAM to docker     : 4GB   ok, but CKA needs 8GB"
  begin "doctor: enough for all of them" mem=8220000000
  launch doctor
  says "RAM to docker     : 8GB   ok"; silent "CKA needs"

  begin "doctor: too little disk"
  echo 24 >"$T/disk"
  launch doctor
  says "disk for images   : 24GB   << LOW: CKAD needs 25GB, and CKA 40GB"
  begin "doctor: just enough disk"
  echo 25 >"$T/disk"
  launch doctor
  says "disk for images   : 25GB   ok, but CKA needs 40GB"
  begin "doctor: enough disk, but not for CKA"
  echo 39 >"$T/disk"
  launch doctor
  says "disk for images   : 39GB   ok, but CKA needs 40GB"
  begin "doctor: disk that cannot be read"
  echo "" >"$T/disk"
  launch doctor
  says "disk for images   : could not be read"
  begin "doctor: enough disk for all of them"
  echo 40 >"$T/disk"
  launch doctor
  says "disk for images   : 40GB   ok"; silent "CKA needs"

  begin "unknown exam"
  launch up nope
  exits 1; says "no exam called nope"; says "ckad-mock-01"; never "compose"

  begin "unknown option"
  launch up --nope
  exits 1; says "unknown option: --nope"; never "compose"

  if [ "$which_one" = sim.ps1 ]; then
    begin "nothing is left behind in the session"
    out=$(cd "$project" && env -u SIM_PORT PATH="$bin:$PATH" "$psh" -NoProfile -ExecutionPolicy Bypass \
      -Command './sim.ps1 status | Out-Null; "left: $(Test-Path Env:SIM_PORT) $(Test-Path Env:SIM_VERSION)"' 2>&1 </dev/null)
    says "left: False False"
  fi

  if [ "$which_one" = sim ] && [ -z "$windows" ]; then
    begin "a narrow window" images=here
    out=$(cd "$project" && PATH="$bin:$PATH" SIM_PORT=$port "$python" - 2>&1 <<'PY'
import fcntl, os, pty, re, struct, termios
pid, fd = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 24, 44, 0, 0))
    os.execvp("bash", ["bash", "./sim", "up", "ckad"])
raw = b""
while True:
    try:
        part = os.read(fd, 4096)
    except OSError:
        break
    if not part:
        break
    raw += part
text = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", raw.decode())
redrawn = [line for line in re.split(r"[\r\n]+", text) if "..." in line]
print("redrawn", len(redrawn), "widest fits", max(map(len, redrawn), default=99) <= 44)
print(max(redrawn, key=len, default=text))
PY
    )
    says "widest fits True"
  fi

  begin "the docker command talks to Podman" images=here "components=Podman Engine Conmon"
  if [ "$which_one" = sim ]; then
    launch up
    exits 1; says "SIM_ENGINE=podman"; never "compose up"
  fi

  if [ "$which_one" = sim ]; then
    begin "the docker command is Podman" images=here "client=docker version 5.5.2"
    launch up
    exits 0; says "Podman is running"; calls "podman compose up"
  fi

  export SIM_ENGINE=podman
  if [ "$which_one" = sim ]; then
    begin "podman" images=here
    launch up
    exits 0; says "Podman is running"; calls "compose up -d --no-build"
    calls "[COMPOSE_FILE=docker-compose.yaml:docker-compose.podman.yaml]"

    begin "rootless podman" images=here rootless=true
    launch up
    exits 1; says "Podman is rootless"; never "compose up"
    launch purge
    exits 1; says "Podman is rootless"; never "compose down"; never "volume rm"

    begin "podman is not running" docker=down rootless=
    launch up
    exits 1; says "Podman is not answering"; says "podman"; never "compose up"
    launch purge
    exits 1; says "Podman is not answering"; never "compose down"

    begin "podman-compose is the provider" images=here provider=1.3.0
    launch up
    exits 1; says "podman-compose is not a substitute"; never "compose up"
    launch purge --all
    exits 1; never "compose down"
  else
    begin "podman is refused" images=here
    launch up
    exits 1; says "Docker only"; never "compose up"
  fi
  SIM_ENGINE=containerd
  begin "an engine nobody knows" images=here
  launch up
  exits 1; says "containerd"; never "compose"
  unset SIM_ENGINE

  if [ "$which_one" = sim ]; then
    begin "no python3"
    printf '#!/bin/sh\nexit 1\n' > "$tmp/bin/python3"; chmod +x "$tmp/bin/python3"
    launch up
    rm "${tmp:?}/bin/python3"
    exits 1; says "python3 is missing"; never "compose"
  fi

  begin "nothing to open"
  launch open
  exits 1; says "not running"

  begin "update during an attempt" session=running
  listen
  launch update
  exits 1; says "attempt is in progress"; never "compose up"; never "compose pull"

  begin "update" "old-images=cjoga/kubestronaut-sim-hub:v9.8.6"
  printf 'cjoga/kubestronaut-sim-%s\n' hub:v9.8.8 facilitator:dev k8s-env:my-fix desktop:v9.8.5-arm64 >> "$T/old-images"
  git clone -q "$project" "$project-newer"
  ( cd "$project-newer" && git config user.name t && git config user.email t@example.invalid \
      && printf 'version: 9.8.8\nappVersion: "v9.8.8"\n' > deploy/helm/kubestronaut-sim/Chart.yaml \
      && git commit -qam two && git tag v9.8.8 )
  ( cd "$project" && git remote add origin "$project-newer" && git fetch -q \
      && git branch -q --set-upstream-to="origin/$(git branch --show-current)" )
  launch update
  exits 0; says "Updated from v9.8.7 to v9.8.8"; calls "compose pull [SIM_VERSION=v9.8.8]"
  calls "image rm cjoga/kubestronaut-sim-hub:v9.8.6"; never "image rm cjoga/kubestronaut-sim-hub:v9.8.8"
  calls "image rm cjoga/kubestronaut-sim-desktop:v9.8.5-arm64"
  never "image rm cjoga/kubestronaut-sim-facilitator:dev"; never "image rm cjoga/kubestronaut-sim-k8s-env:my-fix"

  begin "update after the computer was restarted during an attempt" running=stopped session=running
  launch update
  exits 1; says "attempt is in progress"; never "compose up"

  begin "update without git"
  mv "$project/.git" "$project/not-git"
  launch update
  exits 1; says "not made with git"
}

which_one=$ONLY
scenarios
echo "launcher ($which_one${PSH:+, $PSH}): ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
