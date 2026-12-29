#!/bin/sh
# fetch.sh <url> <file>: download a file and refuse one that is not the file
# checksums.txt lists for that address. images/checksums.sh writes the list.
set -eu
want=$(awk -v url="$1" '$2 == url { print $1 }' "$(dirname "$0")/checksums.txt")
if [ -z "$want" ]; then
  echo "fetch: checksums.txt has nothing for $1 - run images/checksums.sh" >&2
  exit 1
fi
# All errors: without it curl gives up at once on a 403, which a busy site sends too.
curl -fsSL --retry 5 --retry-all-errors -o "$2" "$1"
if ! echo "$want  $2" | sha256sum -c - >/dev/null 2>&1; then
  echo "fetch: $1 is not the file it was: got $(sha256sum "$2" | cut -d' ' -f1), want $want" >&2
  rm -f "$2"
  exit 1
fi
