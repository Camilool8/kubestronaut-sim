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

# Built in two parts so this script does not itself contain the stale name.
stale = "cka-" + "track-plan"
for name in names:
    if name.startswith("docs/superpowers/"):
        continue
    if stale in name:
        fail.append(f"tracked file names {stale}: {name}")
        continue
    path = root / name
    if not path.is_file():
        continue
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        continue
    if stale in text:
        fail.append(f"{name} mentions {stale}")

readme_text = (root / "README.md").read_text(encoding="utf-8")
head = "\n".join(readme_text.splitlines()[:12])
if "https://camilool8.github.io/kubestronaut-sim/" not in head:
    fail.append("README.md first 12 lines lack the website link")
if "https://camilool8.github.io/kubestronaut-sim/docs/" not in head:
    fail.append("README.md first 12 lines lack the docs link")

# The documentation site takes its sidebar from the index, so a page the index
# does not list is a page nobody finds.
index = (root / "docs" / "README.md").read_text(encoding="utf-8")
listed = {destination(t).split("#", 1)[0] for t in link_re.findall(index)}
for page in sorted(docs.glob("*.md")):
    if page.name != "README.md" and page.name not in listed:
        fail.append(f"docs/README.md does not list {page.name}")

quick = re.search(r"^## Quickstart\n(.*?)(?=^## |\Z)", readme_text, re.S | re.M)
quick_body = quick.group(1) if quick else ""
if quick is None:
    fail.append("README.md has no Quickstart section")


def fenced(lang: str, text: str) -> str:
    match = re.search(rf"```{lang}\n(.*?)```", text, re.S)
    return match.group(1) if match else ""


def ordered(block: str, needles: list[str], label: str) -> None:
    if not block:
        fail.append(f"README.md Quickstart lacks a {label} block")
        return
    pos = 0
    for needle in needles:
        found = block.find(needle, pos)
        if found < 0:
            fail.append(f"README.md Quickstart {label} block lacks {needle!r} in order")
            return
        pos = found + len(needle)


clone = "git clone https://github.com/Camilool8/kubestronaut-sim.git"
ordered(
    fenced("bash", quick_body),
    [clone, "cd kubestronaut-sim", "./sim doctor"],
    "bash",
)
ordered(
    fenced("powershell", quick_body),
    [clone, "cd kubestronaut-sim", ".\\sim.ps1 doctor"],
    "PowerShell",
)

if fail:
    for line in fail:
        print(f"check-docs-index: {line}", file=sys.stderr)
    sys.exit(1)
print("check-docs-index: ok")
PY
