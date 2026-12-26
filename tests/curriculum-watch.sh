#!/usr/bin/env bash
# The curriculum watch runs once a week with nobody looking, so its parser is
# tested here against saved shapes of the upstream repository. No network: the
# listing, the README and the existing issues all come from files.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

SCRIPT=.github/scripts/curriculum-watch.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
PASS=0
FAIL=0

# The version the CKA bank declares, so this test needs no edit at a cutover.
now=$(bash tests/check-k8s-pins.sh --list | awk -F'\t' '$5=="CKA"{print $4; exit}')
[ -n "$now" ] || { echo "FAIL: no declared CKA version"; exit 1; }
next="${now%%.*}.$((${now#*.} + 1))"
echo '[]' > "$tmp/issues"

# watch <listing> <readme> [issues] -> sets out and rc
watch() {
  printf '%s\n' "$1" > "$tmp/listing"
  printf '%s\n' "$2" > "$tmp/readme"
  out=$(CURRICULUM_LISTING_FILE=$tmp/listing CURRICULUM_README_FILE=$tmp/readme \
    CURRICULUM_ISSUES_FILE=${3:-$tmp/issues} GITHUB_REPOSITORY=example/repo \
    bash "$SCRIPT" --dry-run 2>&1)
  rc=$?
}
ok() { # name, wanted exit code, wanted text
  if [ "$rc" = "$2" ] && [[ $out == *"$3"* ]]; then PASS=$((PASS + 1))
  else echo "FAIL: $1 — exit $rc, wanted $2 and '$3' in:"; echo "$out"; FAIL=$((FAIL + 1)); fi
}

files=$'CKA_Curriculum.pdf\nCKAD_Curriculum.pdf\nKCNA_Curriculum.pdf\nold-versions/CKA_Curriculum_v9.9.pdf'
readme() { # version
  printf '* [Administrator (CKA)](CKA_Curriculum.pdf) (v%s)\n* [Developer (CKAD)](CKAD_Curriculum.pdf) (v%s)\n* [Associate (KCNA)](KCNA_Curriculum.pdf)\nThe 1 and 8 in 1.8.0 match. [Old](old-versions/CKA_Curriculum_v9.9.pdf) (v9.9)' "$1" "$1"
}

watch "$files" "$(readme "$now")"
ok "README, level" 0 "2 certification(s) compared, none behind"
ok "an exam without a version is reported, not compared" 0 "KCNA: upstream publishes no version"

watch "$files" "$(readme "$next")"
ok "README, ahead" 0 "CKA: upstream $next is AHEAD of the declared $now"
ok "an issue would be opened" 0 "DRY RUN"

echo "[{\"number\":7,\"title\":\"Curriculum watch: upstream has moved to Kubernetes $next\",\"state\":\"CLOSED\"}]" > "$tmp/tracked"
watch "$files" "$(readme "$next")" "$tmp/tracked"
ok "no duplicate issue" 0 "already tracked by #7"

watch "CKA_Curriculum_v$next.pdf" "no versions here"
ok "the older file names still work" 0 "CKA: upstream $next is AHEAD"

watch "$files" "no versions here"
ok "no version anywhere fails the job" 1 "the format changed"

watch "" "$(readme "$now")"
ok "an empty listing fails the job" 1 "could not read the file listing"

echo "curriculum-watch: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
