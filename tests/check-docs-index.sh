#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Every relative Markdown link in the reader-facing docs must resolve to
# a file that exists. A missing docs index, or a leftover pointer at the
# deleted CKA track plan, fails the same way. Silence is not a pass.

python3 - <<'PY'
import pathlib, re, subprocess, sys

root = pathlib.Path(".").resolve()
fail = []

if not (root / "docs" / "README.md").is_file():
    fail.append("docs/README.md is missing")

files = [root / "README.md", root / "CONTRIBUTING.md", root / "SECURITY.md"]
docs = root / "docs"
if docs.is_dir():
    files.extend(sorted(p for p in docs.glob("*.md") if p.is_file()))

link_re = re.compile(r"(?<!!)\[[^\]]*\]\(([^)]+)\)")


def destination(raw: str) -> str:
    target = raw.strip()
    if target.startswith("<") and target.endswith(">"):
        target = target[1:-1].strip()
    if len(target) >= 2 and target[0] in "\"'" and target[-1] == target[0]:
        target = target[1:-1]
    # Optional Markdown title: (url "title") or (url 'title').
    title = re.match(r"""^(\S+)\s+["'].*["']\s*$""", target)
    if title:
        target = title.group(1)
    return target


def skip(target: str) -> bool:
    if not target or target.startswith("#"):
        return True
    return re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I) is not None


for path in files:
    if not path.is_file():
        fail.append(f"missing {path.relative_to(root)}")
        continue
    text = path.read_text(encoding="utf-8")
    for raw in link_re.findall(text):
        target = destination(raw)
        if skip(target):
            continue
        target = target.split("#", 1)[0].strip()
        if not target:
            continue
        resolved = (path.parent / target).resolve()
        try:
            resolved.relative_to(root)
        except ValueError:
            fail.append(f"{path.relative_to(root)}: link escapes the repo: {raw.strip()}")
            continue
        if not resolved.exists():
            fail.append(f"{path.relative_to(root)}: missing {target}")

try:
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=root)
    names = [p.decode() for p in tracked.split(b"\0") if p]
except subprocess.CalledProcessError as exc:
    fail.append(f"git ls-files failed: {exc}")
    names = []

for name in names:
    if name.startswith("docs/superpowers/"):
        continue
    if "cka-track-plan" in name:
        fail.append(f"tracked file names cka-track-plan: {name}")
        continue
    path = root / name
    if not path.is_file():
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        continue
    if "cka-track-plan" in text:
        fail.append(f"{name} mentions cka-track-plan")

if fail:
    for line in fail:
        print(f"check-docs-index: {line}", file=sys.stderr)
    sys.exit(1)
print("check-docs-index: ok")
PY
