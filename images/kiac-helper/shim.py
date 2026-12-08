#!/usr/bin/env python3
"""kind/docker CLI shim inside sim-k8s-env forwarding cluster/node calls to the host kiac bridge."""

import base64
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

URL_FILE = pathlib.Path(os.environ.get("BRIDGE_URL_FILE", "/shared/bridge-url"))
TOKEN_FILE = pathlib.Path(os.environ.get("BRIDGE_TOKEN_FILE", "/shared/bridge-token"))


def bridge_call(payload: dict) -> dict:
    base = URL_FILE.read_text(encoding="utf-8").strip().rstrip("/")
    tok = TOKEN_FILE.read_text(encoding="utf-8").strip()
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        base + "/v1/kiac",
        data=data,
        headers={
            "Authorization": f"Bearer {tok}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=600) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        return {"exitCode": 1, "stdout": "", "stderr": body}


def finish(res: dict) -> int:
    if res.get("stdout"):
        sys.stdout.write(res["stdout"])
    if res.get("stderr"):
        sys.stderr.write(res["stderr"])
    return int(res.get("exitCode", 1))


def parse_flag(args: list, flag: str, default: str = "") -> str:
    for i, a in enumerate(args):
        if a == flag and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(flag + "="):
            return a.split("=", 1)[1]
    return default


def handle_kind(args: list) -> int:
    if not args:
        return 0
    if args[:2] == ["get", "clusters"]:
        return finish(bridge_call({"op": "cluster_list"}))
    if args[:2] == ["get", "nodes"]:
        cluster = parse_flag(args[2:], "--name", "kind")
        return finish(bridge_call({"op": "cluster_nodes", "cluster": cluster}))
    if args[:2] == ["get", "kubeconfig"]:
        cluster = parse_flag(args[2:], "--name", "kind")
        return finish(bridge_call({"op": "cluster_kubeconfig", "cluster": cluster}))
    if args[:2] == ["delete", "cluster"]:
        cluster = parse_flag(args[2:], "--name", "kind")
        return finish(bridge_call({"op": "cluster_delete", "cluster": cluster}))
    if args[:2] == ["create", "cluster"]:
        rest = args[2:]
        cluster = parse_flag(rest, "--name", "kind")
        image = parse_flag(rest, "--image", "")
        cfg = parse_flag(rest, "--config", "")
        kcfg = parse_flag(rest, "--kubeconfig", "")
        cni = ""
        k8s_version = ""
        if "v1.36" in image:
            k8s_version = "1.36"
        if cfg and pathlib.Path(cfg).is_file():
            text = pathlib.Path(cfg).read_text(encoding="utf-8", errors="ignore")
            if "disableDefaultCNI: true" in text:
                cni = "none"
        res = bridge_call(
            {
                "op": "cluster_create",
                "cluster": cluster,
                "k8s_version": k8s_version,
                "cni": cni,
                "workers": 0,
            }
        )
        if res.get("exitCode", 1) == 0 and kcfg:
            kc = bridge_call({"op": "cluster_kubeconfig", "cluster": cluster})
            if kc.get("exitCode", 1) == 0:
                pathlib.Path(kcfg).write_text(kc.get("stdout", ""), encoding="utf-8")
        return finish(res)
    if args[:2] == ["load", "image-archive"]:
        rest = args[2:]
        cluster = parse_flag(rest, "--name", "kind")
        pos = [a for a in rest if not a.startswith("--") and a != cluster]
        archive = pos[-1] if pos else ""
        return finish(bridge_call({"op": "load_image", "cluster": cluster, "archive": archive}))
    if args[:2] == ["load", "docker-image"]:
        rest = args[2:]
        cluster = parse_flag(rest, "--name", "kind")
        pos = [a for a in rest if not a.startswith("--") and a != cluster]
        image = pos[-1] if pos else ""
        return finish(bridge_call({"op": "load_image", "cluster": cluster, "image": image}))
    sys.stderr.write(f"kind shim: unsupported command: {' '.join(args)}\n")
    return 1


def handle_docker(args: list) -> int:
    if not args:
        return 0
    sub = args[0]
    rest = args[1:]
    if sub == "exec":
        use_stdin = False
        idx = 0
        while idx < len(rest) and rest[idx].startswith("-"):
            if "i" in rest[idx]:
                use_stdin = True
            idx += 1
        if idx >= len(rest):
            return 1
        node = rest[idx]
        cmd = rest[idx + 1 :]
        stdin_b64 = ""
        if use_stdin:
            stdin_b64 = base64.b64encode(sys.stdin.buffer.read()).decode("ascii")
        return finish(bridge_call({"op": "node_exec", "node": node, "cmd": cmd, "stdin_b64": stdin_b64}))
    if sub == "inspect":
        fmt = parse_flag(rest, "-f", "") or parse_flag(rest, "--format", "")
        pos = [a for a in rest if not a.startswith("-") and a != fmt]
        node = pos[-1] if pos else ""
        return finish(bridge_call({"op": "node_inspect_running", "node": node}))
    if sub == "start":
        node = rest[-1] if rest else ""
        return finish(bridge_call({"op": "node_start", "node": node}))
    if sub == "pull":
        return 0
    if args[:2] == ["image", "inspect"]:
        fmt = parse_flag(args[2:], "-f", "") or parse_flag(args[2:], "--format", "")
        if "sim.node-ssh" in fmt:
            sys.stdout.write("1\n")
        return 0
    if sub == "import":
        return 0
    sys.stderr.write(f"docker shim: unsupported command: {' '.join(args)}\n")
    return 1


def main():
    prog = pathlib.Path(sys.argv[0]).name
    if prog == "kind":
        sys.exit(handle_kind(sys.argv[1:]))
    if prog == "docker":
        sys.exit(handle_docker(sys.argv[1:]))
    sys.stderr.write(f"shim: unknown invocation {prog}\n")
    sys.exit(1)


if __name__ == "__main__":
    main()
