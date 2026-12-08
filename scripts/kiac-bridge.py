#!/usr/bin/env python3
"""Host-side bridge between containerized kubestronaut-sim services and macOS kiac/container CLIs."""

import base64
import hmac
import http.server
import ipaddress
import json
import os
import pathlib
import secrets
import signal
import socket
import socketserver
import subprocess
import sys
import threading
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent
STATE_DIR = pathlib.Path(os.environ.get("SIM_KIAC_DIR", str(ROOT / ".sim-kiac")))
SHARED_DIR = STATE_DIR / "shared"
SCRIPTS_DIR = ROOT / "scripts"
TOKEN_FILE = SHARED_DIR / "bridge-token"
URL_FILE = SHARED_DIR / "bridge-url"
PORT_FILE = STATE_DIR / "bridge-port"
PID_FILE = STATE_DIR / "bridge.pid"

HOST_EXEC_LOCK = threading.Lock()


def is_allowed_peer(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return addr.is_loopback or addr.is_private


def load_or_create_token() -> str:
    SHARED_DIR.mkdir(parents=True, exist_ok=True)
    if TOKEN_FILE.is_file():
        tok = TOKEN_FILE.read_text(encoding="utf-8").strip()
        if tok:
            return tok
    tok = secrets.token_hex(32)
    tmp = SHARED_DIR / f".bridge-token.{os.getpid()}"
    tmp.write_text(tok + "\n", encoding="utf-8")
    os.chmod(tmp, 0o600)
    tmp.replace(TOKEN_FILE)
    return tok


def container_inspect_json(name: str):
    proc = subprocess.run(
        ["container", "inspect", name],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        return None
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None
    if isinstance(data, list):
        return data[0] if data else None
    return data


def find_key_recursive(obj, key: str):
    if isinstance(obj, dict):
        if key in obj and obj[key]:
            return obj[key]
        for v in obj.values():
            res = find_key_recursive(v, key)
            if res is not None:
                return res
    elif isinstance(obj, list):
        for item in obj:
            res = find_key_recursive(item, key)
            if res is not None:
                return res
    return None


def is_container_running(name: str) -> bool:
    info = container_inspect_json(name)
    if not info:
        return False
    state = find_key_recursive(info, "state")
    if isinstance(state, str):
        return state.lower() == "running"
    status = find_key_recursive(info, "status")
    if isinstance(status, str):
        return status.lower() == "running"
    running = find_key_recursive(info, "running")
    return bool(running)


def container_ip(name: str) -> str:
    info = container_inspect_json(name)
    if not info:
        return ""
    addr = find_key_recursive(info, "ipv4Address")
    if isinstance(addr, str) and addr:
        return addr.split("/", 1)[0]
    return ""


def detect_gateway_ip() -> str:
    proc = subprocess.run(
        ["container", "network", "inspect", "default"],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode == 0 and proc.stdout.strip():
        try:
            data = json.loads(proc.stdout)
            gw = find_key_recursive(data, "ipv4Gateway")
            if isinstance(gw, str) and gw:
                return gw.split("/", 1)[0]
        except json.JSONDecodeError:
            pass
    for name in ("sim-k8s-env", "sim-facilitator", "sim-registry"):
        info = container_inspect_json(name)
        if info:
            gw = find_key_recursive(info, "ipv4Gateway")
            if isinstance(gw, str) and gw:
                return gw.split("/", 1)[0]
    return "192.168.64.1"


def update_shared_hosts() -> dict:
    services = {
        "k8s-env": "sim-k8s-env",
        "registry": "sim-registry",
        "docs-proxy": "sim-docs-proxy",
        "desktop": "sim-desktop",
        "instance-1": "sim-instance-1",
        "instance-2": "sim-instance-2",
        "conductor": "sim-conductor",
        "facilitator": "sim-facilitator",
    }
    lines = ["127.0.0.1 localhost"]
    mapping = {}
    for host, cname in services.items():
        ip = container_ip(cname)
        if ip:
            lines.append(f"{ip} {host}")
            mapping[host] = ip

    # Include kiac cluster node VMs so ssh by node name or alias works directly.
    proc = subprocess.run(
        ["kiac", "get", "clusters", "-o", "json"],
        capture_output=True,
        text=True,
        check=False,
    )
    clusters = []
    if proc.returncode == 0 and proc.stdout.strip():
        try:
            data = json.loads(proc.stdout)
            if isinstance(data, list):
                for item in data:
                    if isinstance(item, dict) and item.get("name"):
                        clusters.append(item["name"])
                    elif isinstance(item, str):
                        clusters.append(item)
        except json.JSONDecodeError:
            pass

    for cl in clusters:
        nodes = list_cluster_nodes(cl)
        for node in nodes:
            ip = container_ip(node)
            if ip:
                lines.append(f"{ip} {node}")
                mapping[node] = ip

    SHARED_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SHARED_DIR / f".hosts.{os.getpid()}"
    tmp.write_text("\n".join(lines) + "\n", encoding="utf-8")
    tmp.replace(SHARED_DIR / "hosts")
    with SERVICE_IPS_LOCK:
        SERVICE_IPS.clear()
        for host, cname in services.items():
            if host in mapping:
                SERVICE_IPS[cname] = mapping[host]
        for k, v in mapping.items():
            if k not in services:
                SERVICE_IPS[k] = v
    return mapping


SERVICE_IPS: dict[str, str] = {}
SERVICE_IPS_LOCK = threading.Lock()


def current_target_ip(cname: str, refresh: bool = False) -> str:
    if not refresh:
        with SERVICE_IPS_LOCK:
            ip = SERVICE_IPS.get(cname, "")
            if ip:
                return ip
    ip = container_ip(cname)
    if ip:
        with SERVICE_IPS_LOCK:
            SERVICE_IPS[cname] = ip
    return ip


def start_tcp_proxy(bind_ip: str, listen_port: int, target_container: str, target_port: int):
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((bind_ip, listen_port))
    srv.listen(64)

    def pipe(src: socket.socket, dst: socket.socket):
        try:
            while True:
                data = src.recv(65536)
                if not data:
                    break
                dst.sendall(data)
        except OSError:
            pass
        finally:
            try:
                dst.shutdown(socket.SHUT_WR)
            except OSError:
                pass

    def handle(client: socket.socket):
        ip = current_target_ip(target_container)
        if not ip:
            client.close()
            return
        upstream = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            upstream.settimeout(3.0)
            upstream.connect((ip, target_port))
            upstream.settimeout(None)
        except OSError:
            upstream.close()
            ip = current_target_ip(target_container, refresh=True)
            if not ip:
                client.close()
                return
            upstream = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            try:
                upstream.settimeout(3.0)
                upstream.connect((ip, target_port))
                upstream.settimeout(None)
            except OSError:
                upstream.close()
                client.close()
                return
        t1 = threading.Thread(target=pipe, args=(client, upstream), daemon=True)
        t2 = threading.Thread(target=pipe, args=(upstream, client), daemon=True)
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        client.close()
        upstream.close()

    def accept_loop():
        while True:
            try:
                conn, _ = srv.accept()
            except OSError:
                break
            threading.Thread(target=handle, args=(conn,), daemon=True).start()

    threading.Thread(target=accept_loop, daemon=True).start()
    return srv


def list_cluster_nodes(cluster: str) -> list:
    proc = subprocess.run(
        ["kiac", "get", "nodes", "--name", cluster],
        capture_output=True,
        text=True,
        check=False,
    )
    nodes = []
    if proc.returncode == 0:
        for raw in proc.stdout.splitlines():
            line = raw.strip()
            if not line:
                continue
            low = line.lower()
            if low.startswith("name") or low.startswith("node"):
                continue
            first = line.split()[0]
            if first.startswith("kiac-"):
                nodes.append(first)
    if not nodes:
        proc2 = subprocess.run(
            ["container", "ls", "--all", "--format", "json"],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc2.returncode == 0 and proc2.stdout.strip():
            try:
                items = json.loads(proc2.stdout)
                prefix = f"kiac-{cluster}-"
                for item in items:
                    cid = find_key_recursive(item, "id") or ""
                    if isinstance(cid, str) and cid.startswith(prefix):
                        nodes.append(cid)
            except json.JSONDecodeError:
                pass
    return sorted(set(nodes))


def update_ssh_forwards() -> None:
    lines = []
    sim_nodes = list_cluster_nodes("sim")
    for node in sim_nodes:
        ip = container_ip(node)
        if not ip:
            continue
        if node.endswith("-control-plane"):
            lines.append(f"2200 {ip} 22 {node} sim-control-plane")
        elif "-worker-" in node:
            idx_str = node.rsplit("-worker-", 1)[-1]
            if idx_str.isdigit():
                port = 2200 + int(idx_str)
                alias = "sim-worker" if idx_str == "1" else f"sim-worker{idx_str}"
                lines.append(f"{port} {ip} 22 {node} {alias}")

    aux_ports = {"sched": 2211, "cni": 2212, "upgrade": 2213, "etcd": 2214}
    for aux, port in aux_ports.items():
        for node in list_cluster_nodes(f"aux-{aux}"):
            ip = container_ip(node)
            if ip and node.endswith("-control-plane"):
                lines.append(f"{port} {ip} 22 {node} aux-{aux}-control-plane")
                break

    SHARED_DIR.mkdir(parents=True, exist_ok=True)
    tmp = SHARED_DIR / f".ssh-forwards.{os.getpid()}"
    tmp.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
    tmp.replace(SHARED_DIR / "ssh-forwards")


def stream_subprocess(cmd, handler, env=None, stdin_bytes=None):
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    proc = subprocess.Popen(
        cmd,
        stdin=subprocess.PIPE if stdin_bytes is not None else subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=merged_env,
    )
    if stdin_bytes is not None and proc.stdin is not None:
        try:
            proc.stdin.write(stdin_bytes)
            proc.stdin.close()
        except BrokenPipeError:
            pass

    handler.close_connection = True
    handler.send_response(200)
    handler.send_header("Content-Type", "application/x-ndjson")
    handler.send_header("Connection", "close")
    handler.end_headers()

    chunks = []
    assert proc.stdout is not None
    while True:
        raw = proc.stdout.readline()
        if not raw:
            break
        text = raw.decode("utf-8", errors="replace")
        chunks.append(text)
        line = text.rstrip("\r\n")
        payload = json.dumps({"line": line}) + "\n"
        try:
            handler.wfile.write(payload.encode("utf-8"))
            handler.wfile.flush()
        except BrokenPipeError:
            proc.kill()
            proc.wait()
            return
    code = proc.wait()
    payload = json.dumps({"exitCode": code, "output": "".join(chunks)}) + "\n"
    try:
        handler.wfile.write(payload.encode("utf-8"))
        handler.wfile.flush()
    except BrokenPipeError:
        pass


class BridgeHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    token = ""

    def log_message(self, format, *args):
        sys.stderr.write("[kiac-bridge] " + (format % args) + "\n")

    def send_json(self, code: int, obj):
        body = (json.dumps(obj) + "\n").encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authorize(self) -> bool:
        peer = self.client_address[0]
        if not is_allowed_peer(peer):
            self.close_connection = True
            self.send_json(403, {"error": "forbidden peer"})
            return False
        auth = self.headers.get("Authorization", "")
        expected = f"Bearer {self.token}"
        if not hmac.compare_digest(auth, expected):
            self.close_connection = True
            self.send_json(401, {"error": "unauthorized"})
            return False
        return True

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        if not self.authorize():
            return
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/healthz":
            self.send_json(200, {"ok": True})
            return
        if parsed.path == "/v1/containers/find":
            qs = urllib.parse.parse_qs(parsed.query)
            svc = (qs.get("service") or [""])[0]
            if not svc:
                self.send_json(400, {"error": "service required"})
                return
            cid = f"sim-{svc}"
            if not is_container_running(cid):
                self.send_json(404, {"error": f"no running container {cid}"})
                return
            self.send_json(200, {"id": cid})
            return
        self.close_connection = True
        self.send_json(404, {"error": "not found"})

    def do_POST(self):
        if not self.authorize():
            return
        parsed = urllib.parse.urlparse(self.path)
        parts = [p for p in parsed.path.split("/") if p]

        if len(parts) == 4 and parts[0] == "v1" and parts[1] == "containers" and parts[3] == "exec":
            cid = urllib.parse.unquote(parts[2])
            body = self.read_json()
            cmd = body.get("cmd") or []
            if not cmd:
                self.send_json(400, {"error": "cmd required"})
                return
            if cid == "sim-k8s-env" and cmd == ["__kiac_bootstrap__"]:
                stream_subprocess(
                    ["bash", str(SCRIPTS_DIR / "kiac-bootstrap.sh"), "--recreate"],
                    self,
                    env={"SIM_KIAC_DIR": str(STATE_DIR)},
                )
                return
            stream_subprocess(["container", "exec", cid] + list(cmd), self)
            return

        if len(parts) == 4 and parts[0] == "v1" and parts[1] == "containers" and parts[3] == "restart":
            cid = urllib.parse.unquote(parts[2])
            _ = self.read_json()
            svc = cid.removeprefix("sim-")
            with HOST_EXEC_LOCK:
                proc = subprocess.run(
                    ["bash", str(SCRIPTS_DIR / "kiac-stack.sh"), "restart", svc],
                    capture_output=True,
                    text=True,
                    env={**os.environ, "SIM_KIAC_DIR": str(STATE_DIR)},
                    check=False,
                )
                update_shared_hosts()
            if proc.returncode != 0:
                self.send_json(500, {"error": proc.stderr.strip() or proc.stdout.strip() or "restart failed"})
                return
            self.send_json(200, {"ok": True})
            return

        if parsed.path == "/v1/kiac":
            self.handle_kiac_op(self.read_json())
            return

        self.close_connection = True
        self.send_json(404, {"error": "not found"})

    def handle_kiac_op(self, body: dict):
        op = body.get("op", "")
        if op == "cluster_list":
            proc = subprocess.run(["kiac", "get", "clusters", "-o", "json"], capture_output=True, text=True, check=False)
            names = []
            if proc.returncode == 0 and proc.stdout.strip():
                try:
                    data = json.loads(proc.stdout)
                    if isinstance(data, list):
                        for item in data:
                            if isinstance(item, dict) and item.get("name"):
                                names.append(item["name"])
                            elif isinstance(item, str):
                                names.append(item)
                except json.JSONDecodeError:
                    pass
            self.send_json(200, {"exitCode": proc.returncode, "stdout": "\n".join(names) + ("\n" if names else ""), "stderr": proc.stderr})
            return

        if op == "cluster_nodes":
            cluster = body.get("cluster", "sim")
            nodes = list_cluster_nodes(cluster)
            self.send_json(200, {"exitCode": 0, "stdout": "\n".join(nodes) + ("\n" if nodes else ""), "stderr": ""})
            return

        if op == "cluster_kubeconfig":
            cluster = body.get("cluster", "sim")
            proc = subprocess.run(["kiac", "get", "kubeconfig", "--name", cluster], capture_output=True, text=True, check=False)
            self.send_json(200, {"exitCode": proc.returncode, "stdout": proc.stdout, "stderr": proc.stderr})
            return

        if op == "cluster_create":
            cluster = body.get("cluster", "")
            k8s_version = body.get("k8s_version", "")
            cni = body.get("cni", "")
            workers = int(body.get("workers", 0))
            if not cluster:
                self.send_json(400, {"error": "cluster required"})
                return
            env = {
                **os.environ,
                "SIM_KIAC_DIR": str(STATE_DIR),
                "AUX_CREATE_CLUSTER": cluster,
                "AUX_CREATE_WORKERS": str(workers),
                "AUX_CREATE_K8S_VERSION": k8s_version,
                "AUX_CREATE_CNI": cni,
            }
            with HOST_EXEC_LOCK:
                proc = subprocess.run(
                    ["bash", str(SCRIPTS_DIR / "kiac-aux-create.sh")],
                    capture_output=True,
                    text=True,
                    env=env,
                    check=False,
                )
                update_ssh_forwards()
                update_shared_hosts()
            self.send_json(200, {"exitCode": proc.returncode, "stdout": proc.stdout, "stderr": proc.stderr})
            return

        if op == "cluster_delete":
            cluster = body.get("cluster", "")
            if not cluster:
                self.send_json(400, {"error": "cluster required"})
                return
            with HOST_EXEC_LOCK:
                proc = subprocess.run(["kiac", "delete", "cluster", "--name", cluster], capture_output=True, text=True, check=False)
                update_ssh_forwards()
                update_shared_hosts()
            self.send_json(200, {"exitCode": proc.returncode, "stdout": proc.stdout, "stderr": proc.stderr})
            return

        if op == "load_image":
            cluster = body.get("cluster", "sim")
            image = body.get("image", "")
            archive = body.get("archive", "")
            if not image and not archive:
                self.send_json(400, {"error": "image or archive required"})
                return
            nodes = list_cluster_nodes(cluster)
            if not nodes:
                self.send_json(200, {"exitCode": 1, "stdout": "", "stderr": f"no nodes for cluster {cluster}"})
                return
            if image:
                for node in nodes:
                    ls_proc = subprocess.run(
                        ["container", "exec", node, "ctr", "-n", "k8s.io", "images", "ls", "-q"],
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    existing = set(ls_proc.stdout.splitlines())
                    candidates = {image, f"docker.io/{image}"}
                    if "/" not in image:
                        candidates.add(f"docker.io/library/{image}")
                    if existing & candidates:
                        continue
                    p_pull = subprocess.run(
                        ["container", "exec", node, "crictl", "pull", image],
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    if p_pull.returncode != 0:
                        self.send_json(200, {"exitCode": p_pull.returncode, "stdout": p_pull.stdout, "stderr": p_pull.stderr})
                        return
                self.send_json(200, {"exitCode": 0, "stdout": "", "stderr": ""})
                return
            if archive:
                host_archive = str(SHARED_DIR / archive.removeprefix("/shared/")) if archive.startswith("/shared/") else archive
                for node in nodes:
                    with open(host_archive, "rb") as fh:
                        p_imp = subprocess.run(
                            ["container", "exec", "-i", node, "ctr", "-n", "k8s.io", "images", "import", "-"],
                            input=fh.read(),
                            capture_output=True,
                            check=False,
                        )
                    if p_imp.returncode != 0:
                        self.send_json(
                            200,
                            {
                                "exitCode": p_imp.returncode,
                                "stdout": p_imp.stdout.decode("utf-8", errors="replace"),
                                "stderr": p_imp.stderr.decode("utf-8", errors="replace"),
                            },
                        )
                        return
            self.send_json(200, {"exitCode": 0, "stdout": "", "stderr": ""})
            return

        if op == "node_exec":
            node = body.get("node", "")
            cmd = body.get("cmd") or []
            stdin_b64 = body.get("stdin_b64", "")
            if not node or not cmd:
                self.send_json(400, {"error": "node and cmd required"})
                return
            stdin_bytes = base64.b64decode(stdin_b64) if stdin_b64 else None
            flags = ["-i"] if stdin_bytes is not None else []
            proc = subprocess.run(
                ["container", "exec"] + flags + [node] + list(cmd),
                input=stdin_bytes,
                capture_output=True,
                check=False,
            )
            self.send_json(
                200,
                {
                    "exitCode": proc.returncode,
                    "stdout": proc.stdout.decode("utf-8", errors="replace"),
                    "stderr": proc.stderr.decode("utf-8", errors="replace"),
                },
            )
            return

        if op == "node_inspect_running":
            node = body.get("node", "")
            running = "true" if is_container_running(node) else "false"
            self.send_json(200, {"exitCode": 0, "stdout": running + "\n", "stderr": ""})
            return

        if op == "node_start":
            node = body.get("node", "")
            proc = subprocess.run(["container", "start", node], capture_output=True, text=True, check=False)
            update_ssh_forwards()
            update_shared_hosts()
            self.send_json(200, {"exitCode": proc.returncode, "stdout": proc.stdout, "stderr": proc.stderr})
            return

        if op == "refresh_hosts":
            update_ssh_forwards()
            mapping = update_shared_hosts()
            self.send_json(200, {"exitCode": 0, "hosts": mapping})
            return

        self.send_json(400, {"error": f"unknown op {op}"})


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main():
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    SHARED_DIR.mkdir(parents=True, exist_ok=True)
    tok = load_or_create_token()
    BridgeHandler.token = tok

    port = int(os.environ.get("SIM_BRIDGE_PORT", "19000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), BridgeHandler)
    ui_bind = os.environ.get("SIM_BIND", "127.0.0.1")
    ui_port = int(os.environ.get("SIM_UI_PORT", "8080"))
    proxies = [
        start_tcp_proxy(ui_bind, ui_port, "sim-facilitator", 8080),
        start_tcp_proxy(ui_bind, 8081, "kiac-sim-control-plane", 80),
        start_tcp_proxy(ui_bind, 8443, "kiac-sim-control-plane", 443),
        start_tcp_proxy(ui_bind, 30080, "kiac-sim-control-plane", 30080),
        start_tcp_proxy(ui_bind, 30081, "kiac-sim-control-plane", 30081),
        start_tcp_proxy(ui_bind, 30082, "kiac-sim-control-plane", 30082),
    ]
    gw = detect_gateway_ip()
    URL_FILE.write_text(f"http://{gw}:{port}\n", encoding="utf-8")
    PORT_FILE.write_text(f"{port}\n", encoding="utf-8")
    PID_FILE.write_text(f"{os.getpid()}\n", encoding="utf-8")

    def close_proxies():
        for p in proxies:
            try:
                p.close()
            except OSError:
                pass

    def shutdown_handler(_signum, _frame):
        close_proxies()
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, shutdown_handler)
    signal.signal(signal.SIGINT, shutdown_handler)
    try:
        server.serve_forever()
    finally:
        close_proxies()
        server.server_close()
        PID_FILE.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
