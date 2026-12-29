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

# Ways to bring something in that fetch.sh does not see.
LOOSE = re.compile(r"\b(?:curl|wget)\s|https?://|\bgit\s+clone\b|\bpipx?3?\s+install\b", re.I)

bad = []
files = sorted(pathlib.Path(".").glob("*/Dockerfile")) + sorted(pathlib.Path("..").glob("*/Dockerfile"))
fetchers = {f.read_bytes() for f in pathlib.Path(".").glob("*/fetch.sh")}
if len(fetchers) != 1:
    bad.append("the fetch.sh files differ; they must be the same")
for file in files:
    image = file.parent
    lines = [l for l in file.read_text().splitlines() if not l.lstrip().startswith("#")]
    code = "\n".join(lines).replace("\\\n", " ")
    args = {}
    for name, value in re.findall(r"^ARG (\w+)=(\S+)", code, re.M):
        if args.setdefault(name, value) != value:
            bad.append(f"{file} gives {name} two values: {args[name]} and {value}")
    quoted = re.findall(r'/fetch\.sh +"([^"]+)"', code)
    if len(quoted) != len(re.findall(r"/fetch\.sh +(?!checksums)[^&\s]", code)):
        bad.append(f'{file}: write every address as fetch.sh "https://..."')
    rest = re.sub(r'/fetch\.sh +"[^"]+"', "", code)
    # Installing curl is fine, calling it is not.
    rest = re.sub(r"(?:apk add|apt-get install)[^&;]*", "", rest)
    for l in rest.splitlines():
        found = LOOSE.search(l)
        if found:
            bad.append(f"{file} brings something in without fetch.sh: ...{l[found.start():][:60]}")
    urls = []
    for template in quoted:
        unknown = [n for n in re.findall(r"\$\{(\w+)\}", template) if n != "ARCH" and n not in args]
        if unknown:
            bad.append(f"{file}: {template} uses {unknown[0]}, which no ARG gives a value")
            continue
        for arch in ("amd64", "arm64"):
            url = re.sub(r"\$\{(\w+)\}", lambda m: {**args, "ARCH": arch}[m.group(1)], template)
            if url not in urls:
                urls.append(url)
    listed = image / "checksums.txt"
    if not urls and not listed.exists():
        continue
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
    print(f"checksums: every download in {len(files)} Dockerfiles is checked")
PY
