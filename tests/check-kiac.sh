#!/usr/bin/env bash
# Exercise the host bridge with stub CLIs and in-memory HTTP requests.
set -euo pipefail
cd "$(dirname "$0")/.."

PASS=0
FAIL=0

ok() {
  if [ "$2" = "$3" ]; then
    PASS=$((PASS + 1))
  else
    echo "FAIL: $1 — got '$2', want '$3'" >&2
    FAIL=$((FAIL + 1))
  fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

mkdir -p "${tmp}/bin" "${tmp}/state/shared"
cat > "${tmp}/bin/kiac" <<'STUB'
#!/usr/bin/env bash
[ "$KUBECONFIG" = "$SIM_KIAC_DIR/kiac-kubeconfig" ] || exit 97
echo "kiac $*" >> "$SIM_KIAC_DIR/calls"
case "$1 $2" in
  "get kubeconfig") echo 'kind: Config' ;;
  "create cluster") cp "$SIM_KIAC_DIR/created" "$SIM_KIAC_DIR/inventory" ;;
  "delete cluster") echo '[]' > "$SIM_KIAC_DIR/inventory" ;;
  *) exit 98 ;;
esac
STUB
cat > "${tmp}/bin/container" <<'STUB'
#!/usr/bin/env bash
case "$1" in
  ls) cat "$SIM_KIAC_DIR/inventory" ;;
  exec)
    echo "container $*" >> "$SIM_KIAC_DIR/calls"
    if [ "$2" = -i ]; then
      cat >> "$SIM_KIAC_DIR/imported"
    fi ;;
  *) exit 99 ;;
esac
STUB
chmod +x "${tmp}/bin/kiac" "${tmp}/bin/container"

PATH="${tmp}/bin:${PATH}" SIM_KIAC_DIR="${tmp}/state" PYTHONPATH=scripts python3 - <<'PY'
import contextlib, importlib.util, io, ipaddress, json, os, stat
from types import SimpleNamespace
import kiac_resources as resources

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

bridge = load("kiac_bridge", "scripts/kiac-bridge.py")
state = bridge.STATE_DIR
shared = bridge.SHARED_DIR
inventory = state / "inventory"
calls = state / "calls"
calls.touch()
inventory.write_text("[]")

def item(name, owned=False):
    labels = {resources.LABEL: str(state)} if owned else {}
    return {"id": name, "status": {"state": "running"},
            "configuration": {"labels": labels, "creationDate": "today"}}

items = [item("kiac-sim-control-plane"), item("kiac-sim-worker-1")]
(state / "created").write_text(json.dumps(items))
resources.create("sim", 1, [])
items += [item("kiac-aux-etcd-control-plane"), item("sim-instance-1", True),
          item("sim-instance-2"), item("kiac-aux-personal-control-plane")]
(state / "created").write_text(json.dumps(items))
resources.create("aux-etcd", 0, [])

old = bridge.rotate_token()
token = bridge.rotate_token()
assert len(token) == 64 and token != old
assert bridge.TOKEN_FILE.read_text().strip() == token
assert stat.S_IMODE(bridge.TOKEN_FILE.stat().st_mode) == 0o600
assert not (shared / "bridge-token").exists()
bridge.BridgeHandler.token = token
server = SimpleNamespace(subnet=ipaddress.ip_network("192.168.128.0/24"))

# Drive BaseHTTPRequestHandler, including routing and authentication, without
# requiring a listening socket or a running container service in CI.
class Request:
    def __init__(self, data):
        self.data = data
        self.response = b""
    def makefile(self, *args):
        return io.BytesIO(self.data)
    def sendall(self, data):
        self.response += data

def call(body=None, path="/v1/kiac", auth=token, peer="127.0.0.1", expect=200):
    method = "GET" if body is None else "POST"
    raw = b"" if body is None else json.dumps(body).encode()
    header = f"{method} {path} HTTP/1.1\r\nConnection: close\r\nContent-Length: {len(raw)}\r\n"
    if auth:
        header += f"Authorization: Bearer {auth}\r\n"
    req = Request((header + "\r\n").encode() + raw)
    with contextlib.redirect_stderr(io.StringIO()):
        bridge.BridgeHandler(req, (peer, 12345), server)
    headers, data = req.response.split(b"\r\n\r\n", 1)
    assert int(headers.split()[1]) == expect, (body, path, req.response)
    return json.loads(data)

assert call({"op": "cluster_list"})["stdout"].splitlines() == ["sim", "aux-etcd"]
assert call({"op": "cluster_nodes", "cluster": "sim"})["stdout"].splitlines() == [
    "kiac-sim-control-plane", "kiac-sim-worker-1"]
assert call({"op": "node_inspect_running", "node": "kiac-sim-control-plane"})["stdout"].strip() == "true"

call(path="/healthz", peer="192.168.128.2")
call(path="/healthz", peer="192.168.64.2", expect=403)
call(path="/v1/containers/find?service=instance-1")
assert call({"op": "cluster_kubeconfig", "cluster": "sim"})["stdout"] == "kind: Config\n"
(shared / "file.tar").write_bytes(b"contents")
call({"op": "load_image", "archive": "/shared/file.tar"})
assert (state / "imported").read_bytes() == b"contentscontents"

before = calls.read_text()
for auth in (None, old, "wrong"):
    call(path="/healthz", auth=auth, expect=401)
    call({"op": "cluster_delete", "cluster": "aux-etcd"}, auth=auth, expect=401)
for name in ("--help", "personal", "aux-personal", "sim-other"):
    call(path="/v1/containers/find?service=" + name, expect=400)
    for op in ("cluster_nodes", "cluster_delete", "cluster_kubeconfig", "load_image"):
        call({"op": op, "cluster": name, "image": "alpine"}, expect=400)
    for op in ("node_exec", "node_start", "node_inspect_running"):
        call({"op": op, "node": name, "cmd": ["true"]}, expect=400)
for cid in ("%2D%2Dhelp", "sim-other", "sim-instance-2", "sim-instance-1%2Fx"):
    call({"cmd": ["true"]}, f"/v1/containers/{cid}/exec", expect=400)
call({"op": "node_start", "node": "kiac-sim-worker-2"}, expect=400)
(shared / "link").symlink_to(bridge.TOKEN_FILE)
(shared / "dir").symlink_to(bridge.BRIDGE_DIR)
for path in (str(bridge.TOKEN_FILE), "/shared/../bridge/bridge-token", "/shared/link",
             "/shared/dir/bridge-token", "/shared//file.tar", "file.tar", "/shared/"):
    call({"op": "load_image", "archive": path}, expect=400)
items[0]["configuration"]["creationDate"] = "replacement"
inventory.write_text(json.dumps(items))
call({"op": "cluster_kubeconfig", "cluster": "sim"}, expect=400)
assert calls.read_text() == before
assert call({"op": "cluster_delete", "cluster": "aux-etcd"})["exitCode"] == 0
assert not resources.record("aux-etcd").exists()
PY
ok "bridge HTTP and ownership checks" "$?" "0"

echo "check-kiac: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
