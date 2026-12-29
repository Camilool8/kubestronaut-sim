#!/usr/bin/env bash
# Every relative link and anchor in the reader-facing Markdown points to a file
# and a heading that exist, by the anchor rules GitHub uses. A renamed heading
# breaks a link without breaking anything else, so nothing else notices.
#
#   bash tests/check-md-links.sh
set -euo pipefail
cd "$(dirname "$0")/.."

python3 - <<'PY'
import pathlib, re, sys, unicodedata
from urllib.parse import unquote

root = pathlib.Path(".").resolve()
files = [root / n for n in ("README.md", "CONTRIBUTING.md", "SECURITY.md")]
files += sorted((root / "docs").glob("*.md"))

FENCE = re.compile(r"^\s*(`{3,}|~{3,})")


def prose(path):
    """(line number, line) for every line outside a fenced code block."""
    fence = None
    for number, line in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        mark = FENCE.match(line)
        if fence:
            if mark and mark[1][0] == fence[0] and len(mark[1]) >= len(fence):
                fence = None
            continue
        if mark:
            fence = mark[1]
            continue
        yield number, line


def slug(heading):
    """GitHub's: the rendered text, lower case, punctuation gone, spaces to hyphens."""
    parts = re.split(r"(`[^`]*`)", heading)
    for i, part in enumerate(parts):
        if part.startswith("`"):
            parts[i] = part.strip("`")
        else:
            part = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", part)
            part = re.sub(r"<[^>]+>", "", part)
            parts[i] = re.sub(r"(?<!\w)[*_]+|[*_]+(?!\w)", "", part)
    text = "".join(parts).strip().lower()
    kept = "".join(c for c in text if c in " -_" or unicodedata.category(c)[0] in "LNM")
    return kept.replace(" ", "-")


def anchors(path):
    seen, out = {}, set()
    for _, line in prose(path):
        out.update(re.findall(r"""<a\s[^>]*?(?:id|name)=["']([^"']+)["']""", line))
        heading = re.match(r"^ {0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$", line)
        if not heading:
            continue
        base = slug(heading[1])
        name = base
        while name in out:
            seen[base] = seen.get(base, 0) + 1
            name = f"{base}-{seen[base]}"
        out.add(name)
    return out


def targets(path):
    # A link's text may wrap over two lines, so the whole page is searched at once.
    lines = list(prose(path))
    text = "\n".join(line for _, line in lines)
    text = re.sub(r"(`+)(?:(?!\1).)+?\1", lambda m: "x" * len(m[0]), text)
    patterns = (
        r"\]\(\s*<?([^)\s>]+)>?(?:\s+[\"'][^)]*)?\)",  # [text](url "title")
        r"(?m)^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)",        # [label]: url
        r"""<(?:a|img|source)\b[^>]*?\s(?:href|src|srcset)=["']([^"']+)["']""",
    )
    for pattern in patterns:
        for m in re.finditer(pattern, text):
            yield lines[text.count("\n", 0, m.start(1))][0], m[1]


fail, checked, cache = [], 0, {}
for path in files:
    for number, target in targets(path):
        if re.match(r"^([a-z][a-z0-9+.-]*:|//)", target, re.I):
            continue
        checked += 1
        where = f"{path.relative_to(root)}:{number}"
        name, _, anchor = target.partition("#")
        dest = (path.parent / unquote(name)).resolve() if name else path
        if not dest.is_relative_to(root) or not dest.exists():
            fail.append(f"{where}: no such file: {target}")
        elif anchor and dest.suffix == ".md":
            if dest not in cache:
                cache[dest] = anchors(dest)
            if unquote(anchor) not in cache[dest]:
                fail.append(f"{where}: no such heading: {target}")

for line in fail:
    print(f"check-md-links: {line}", file=sys.stderr)
if fail or not checked:
    sys.exit(1)
print(f"check-md-links: {checked} relative links in {len(files)} files resolve")
PY
