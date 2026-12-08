#!/usr/bin/env bash
# Offline verification of kiac integration helpers (node-names, dns, bridge, shim).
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

# 1. Node-name resolution (default kind vs /shared/node-map).
. banks/_lib/node-names.sh
ok "node-names default" "$(resolve_sim_node sim-worker3)" "sim-worker3"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cat > "${tmp}/node-map" <<'EOF'
sim-control-plane kiac-sim-control-plane
sim-worker kiac-sim-worker-1
sim-worker3 kiac-sim-worker-3
aux-etcd-control-plane kiac-aux-etcd-control-plane
EOF

mapped=$(awk -v k="sim-worker3" '$1 == k { print $2; exit }' "${tmp}/node-map")
ok "node-names map lookup" "$mapped" "kiac-sim-worker-3"

# 2. DNS forwarder unit checks (images/kiac-helper/dns.py).
python3 - "${tmp}/hosts" <<'PY'
import importlib.util, pathlib, socket, struct, sys

hosts_path = pathlib.Path(sys.argv[1])
hosts_path.write_text("192.168.64.10 registry\n192.168.64.11 docs-proxy\n", encoding="utf-8")

spec = importlib.util.spec_from_file_location("kiac_dns", "images/kiac-helper/dns.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod.HOSTS_FILE = hosts_path

def make_query(name: str, qtype: int = 1) -> bytes:
    header = struct.pack("!HHHHHH", 0x1234, 0x0100, 1, 0, 0, 0)
    labels = b"".join(bytes([len(p)]) + p.encode() for p in name.split(".")) + b"\x00"
    return header + labels + struct.pack("!HH", qtype, 1)

resp = mod.resolve_query(make_query("registry", 1), ["127.0.0.1"])
assert resp[:2] == b"\x12\x34"
assert socket.inet_ntoa(resp[-4:]) == "192.168.64.10"

aaaa = mod.resolve_query(make_query("docs-proxy", 28), ["127.0.0.1"])
ancount = struct.unpack("!H", aaaa[6:8])[0]
assert ancount == 0
PY
ok "dns.py resolve_query" "$?" "0"

# 3. In-process bridge + kind/docker shim verification against stubbed kiac/container CLIs.
mkdir -p "${tmp}/bin" "${tmp}/state/shared"
cat > "${tmp}/bin/kiac" <<'EOF'
#!/usr/bin/env bash
case "${1:-} ${2:-}" in
  "get clusters")
    echo '[{"name":"sim"},{"name":"aux-etcd"}]' ;;
  "get nodes")
    echo 'NAME STATUS'
    echo 'kiac-sim-control-plane Ready'
    echo 'kiac-sim-worker-1 Ready' ;;
  "get kubeconfig")
    echo 'apiVersion: v1'
    echo 'kind: Config' ;;
  *)
    exit 0 ;;
esac
EOF
cat > "${tmp}/bin/container" <<'EOF'
#!/usr/bin/env bash
case "${1:-}" in
  network)
    echo '[{"ipv4Gateway":"192.168.64.1/24"}]' ;;
  inspect)
    echo '[{"status":{"state":"running","networks":[{"ipv4Address":"192.168.64.25/24"}]}}]' ;;
  exec)
    shift
    [ "${1:-}" = "-i" ] && shift
    node=$1; shift
    if [ "$1" = "cat" ]; then
      cat
    else
      echo "exec:${node}:$*"
    fi ;;
  ls)
    echo '[]' ;;
  *)
    exit 0 ;;
esac
EOF
chmod +x "${tmp}/bin/kiac" "${tmp}/bin/container"

PATH="${tmp}/bin:${PATH}" SIM_KIAC_DIR="${tmp}/state" python3 - <<'PY'
import importlib.util, io, os, sys

spec_b = importlib.util.spec_from_file_location("kiac_bridge", "scripts/kiac-bridge.py")
bridge = importlib.util.module_from_spec(spec_b)
spec_b.loader.exec_module(bridge)

spec_s = importlib.util.spec_from_file_location("kiac_shim", "images/kiac-helper/shim.py")
shim = importlib.util.module_from_spec(spec_s)
spec_s.loader.exec_module(shim)

class FakeHandler:
    def __init__(self):
        self.code = None
        self.body = None
    def send_json(self, code, obj):
        self.code = code
        self.body = obj

def direct_bridge_call(payload):
    h = FakeHandler()
    bridge.BridgeHandler.handle_kiac_op(h, payload)
    assert h.code == 200, h.code
    return h.body

shim.bridge_call = direct_bridge_call

buf = io.StringIO()
old_out = sys.stdout
sys.stdout = buf
try:
    assert shim.handle_kind(["get", "clusters"]) == 0
    assert buf.getvalue().strip().splitlines() == ["sim", "aux-etcd"]

    buf.truncate(0); buf.seek(0)
    assert shim.handle_kind(["get", "nodes", "--name", "sim"]) == 0
    assert buf.getvalue().strip().splitlines() == ["kiac-sim-control-plane", "kiac-sim-worker-1"]

    buf.truncate(0); buf.seek(0)
    assert shim.handle_docker(["inspect", "-f", "{{.State.Running}}", "kiac-sim-control-plane"]) == 0
    assert buf.getvalue().strip() == "true"
finally:
    sys.stdout = old_out

# Verify token & peer checks.
assert bridge.is_allowed_peer("127.0.0.1")
assert bridge.is_allowed_peer("192.168.64.5")
assert not bridge.is_allowed_peer("8.8.8.8")
tok = bridge.load_or_create_token()
assert len(tok) == 64
PY
ok "bridge + shim in-process checks" "$?" "0"

echo "check-kiac: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
