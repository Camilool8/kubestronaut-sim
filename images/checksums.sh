#!/usr/bin/env bash
# The checksum of every file the images download, for both processor types.
#
#   images/checksums.sh           write images/*/checksums.txt. Run it after
#                                 changing a version, and read the diff: only
#                                 the files you meant to change may differ.
#   images/checksums.sh --check   offline: every download has a checksum, and
#                                 nothing is downloaded without one. CI runs it.
set -euo pipefail
cd "$(dirname "$0")"
exec python3 - "${1:-}" <<'PY'
import hashlib, pathlib, re, sys, urllib.request

check = sys.argv[1] == "--check"
if sys.argv[1] not in ("", "--check"):
    sys.exit("usage: images/checksums.sh [--check]")

def get(url):
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()

def published(url):
    """What the project itself says the checksum is, where it says so."""
    name = url.rsplit("/", 1)[1]
    if url.startswith("https://dl.k8s.io/"):
        return get(url + ".sha256").decode().split()[0]
    if url.startswith(("https://kind.sigs.k8s.io/", "https://get.helm.sh/")):
        return get(url + ".sha256sum").decode().split()[0]
    if "/etcd-io/etcd/" in url:
        lines = get(url.rsplit("/", 1)[0] + "/SHA256SUMS").decode().splitlines()
        return next(l.split()[0] for l in lines if l.split()[1].lstrip("*") == name)
    return hashlib.sha256(get(url)).hexdigest()

bad = []
images = [pathlib.Path("k8s-env"), pathlib.Path("instance")]
if len({(i / "fetch.sh").read_bytes() for i in images}) != 1:
    bad.append("the fetch.sh files differ; they must be the same")
for image in images:
    text = (image / "Dockerfile").read_text().replace("\\\n", " ")
    code = "\n".join(l for l in text.splitlines() if not l.startswith("#"))
    args = dict(re.findall(r"^ARG (\w+)=(\S+)", code, re.M))
    if re.search(r"\b(curl|wget) +-|^ADD +http", code, re.M):
        bad.append(f"{image}/Dockerfile downloads something without fetch.sh")
    urls = []
    for template in re.findall(r'fetch\.sh +"([^"]+)"', code):
        for arch in ("amd64", "arm64"):
            url = re.sub(r"\$\{(\w+)\}", lambda m: {**args, "ARCH": arch}[m.group(1)], template)
            if url not in urls:
                urls.append(url)
    if not urls:
        bad.append(f"{image}/Dockerfile has no fetch.sh line this script can read")
    listed = image / "checksums.txt"
    if not check:
        listed.write_text("".join(f"{published(u)}  {u}\n" for u in sorted(urls)))
        print(f"{listed}: {len(urls)} files")
        continue
    have = dict(reversed(l.split()) for l in listed.read_text().splitlines()) if listed.exists() else {}
    bad += [f"{listed} has no checksum for {u}" for u in urls if not re.fullmatch(r"[0-9a-f]{64}", have.get(u, ""))]
    bad += [f"{listed} still lists {u}, which nothing downloads" for u in have if u not in urls]
if bad:
    print("\n".join(bad), file=sys.stderr)
    sys.exit("checksums: run images/checksums.sh and read the diff")
if check:
    print("checksums: every download is checked")
PY
