#!/usr/bin/env bash
# What goes into the published images is what was reviewed: every download has a
# checksum in the repository, a file that does not match is refused, and every
# workflow action is pinned to a commit rather than to a tag that can move.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

PASS=0
FAIL=0
ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

bash images/checksums.sh --check; ok "every download has a checksum" "$?" "0"

tmp=$(mktemp -d) || exit 1
trap 'rm -rf "${tmp:?}"' EXIT
mkdir "$tmp/bin"
cp images/k8s-env/fetch.sh "$tmp/"
# curl ... -o <file> <url>: the "download" is whatever $CONTENT says.
cat > "$tmp/bin/curl" <<'STUB'
#!/bin/sh
while [ "$1" != -o ]; do shift; done
printf '%s' "$CONTENT" > "$2"
STUB
chmod +x "$tmp/bin/curl"
printf '%s  https://example.invalid/tool\n' "$(printf good | sha256sum | cut -d' ' -f1)" > "$tmp/checksums.txt"
fetch() { PATH="$tmp/bin:$PATH" CONTENT=$1 sh "$tmp/fetch.sh" "$2" "$tmp/out" 2>"$tmp/why"; }
fetch good https://example.invalid/tool; ok "the listed file is accepted" "$? $(cat "$tmp/out")" "0 good"
fetch evil https://example.invalid/tool; ok "another file under the same address is refused" "$?" "1"
ok "and is not left behind" "$(find "$tmp" -name out)" ""
fetch good https://example.invalid/other; ok "an address that is not listed is refused" "$?" "1"

loose=$(grep -rnE '^[^#]*uses: ' .github/workflows | grep -vE 'uses: [A-Za-z0-9_./-]+@[0-9a-f]{40} # v[0-9]+\.[0-9]+\.[0-9]+$' || true)
ok "every action is pinned to a commit, with its version beside it" "$loose" ""

echo "supply-chain: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
