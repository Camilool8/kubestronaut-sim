#!/usr/bin/env bash
# A new attempt starts on clean machines: the reset leaves a mark, and the next
# start of the machine puts its home folders back as the image made them. A
# restart without the mark, in the middle of an attempt, keeps the work.
# Runs the real entrypoints of the exam machine and the desktop up to where
# they wait for the cluster, with every path moved into a temp directory.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

PASS=0
FAIL=0
ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT

# These scripts delete what they find. One path left where it was would delete
# the files of whoever runs this, so nothing runs until none is left.
relocate() { # entrypoint, copy
  # Twice: of two paths side by side, one pass only sees the first.
  local move="s#(^|[^A-Za-z0-9_.@])/(tmp|root|home|shared|banks|run|etc|usr/share|opt|var)(/|[^A-Za-z0-9_]|\$)#\\1@AT@/\\2\\3#g"
  sed -E -e "$move" -e "$move" "$1" \
    | sed "s#@AT@#$work/m#g" > "$2"
  if sed "s#$work/m/##g" "$2" | grep -nE '(^|[^A-Za-z0-9_.])/(tmp|root|home)(/|[^A-Za-z0-9_]|$)'; then
    echo "FAIL: $1 has a path this check could not move"; exit 1
  fi
}

machine() { # entrypoint: a machine somebody has worked on
  rm -rf "${work:?}/m"
  mkdir -p "$work/m/home/candidate/.config" "$work/m/tmp" "$work/m/root" "$work/m/run" "$work/m/etc/sim" \
    "$work/m/shared" "$work/m/usr/share/sim/clean/home/candidate" "$work/m/usr/share/sim/clean/root"
  echo clean > "$work/m/usr/share/sim/clean/home/candidate/.bashrc"
  echo clean > "$work/m/usr/share/sim/clean/root/.bashrc"
  echo mine > "$work/m/home/candidate/.bashrc"
  echo answer > "$work/m/home/candidate/.bash_history"
  echo answer > "$work/m/home/candidate/.config/kept"
  echo answer > "$work/m/root/.bash_history"
  echo answer > "$work/m/tmp/pod.yaml"
  echo 77 > "$work/m/tmp/.X1-lock"
  relocate "$1" "$work/entrypoint.sh"
}
start() { # runs the entrypoint until it waits, then stops it
  # Emptied here and not by the process below, which may come too late: the loop
  # would read "waiting" from the start before and stop this one at once.
  : > "$work/out"
  bash "$work/entrypoint.sh" > "$work/out" 2>&1 &
  local pid=$!
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    grep -q waiting "$work/out" && break
    sleep 0.2
  done
  kill -KILL "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
  grep -c waiting "$work/out"
}
has() { [ -e "$work/m/$1" ] && echo yes || echo no; }

for name in instance desktop; do
  entrypoint=images/$name/entrypoint.sh

  machine "$entrypoint"
  ok "$name, restarted: it starts"            "$(start)" "1"
  ok "$name, restarted: the work stays"       "$(has home/candidate/.config/kept)$(has home/candidate/.bash_history)$(has tmp/pod.yaml)" "yesyesyes"
  ok "$name, restarted: changed files stay"   "$(cat "$work/m/home/candidate/.bashrc")" "mine"

  machine "$entrypoint"
  : > "$work/m/etc/sim/new-attempt"
  ok "$name, new attempt: it starts"          "$(start)" "1"
  ok "$name, new attempt: the work is gone"   "$(has home/candidate/.config/kept)$(has home/candidate/.bash_history)$(has tmp/pod.yaml)" "nonono"
  ok "$name, new attempt: the home is back"   "$(cat "$work/m/home/candidate/.bashrc")" "clean"
  ok "$name, new attempt: the mark is gone"   "$(has etc/sim/new-attempt)" "no"
done

machine images/desktop/entrypoint.sh
start >/dev/null
ok "desktop, restarted: the display's old lock is gone" "$(has tmp/.X1-lock)" "no"

machine images/instance/entrypoint.sh
: > "$work/m/etc/sim/new-attempt"
start >/dev/null
ok "instance, new attempt: root's history too" "$(has root/.bash_history)$(cat "$work/m/root/.bashrc")" "noclean"

for name in instance desktop; do
  ok "$name: the image keeps a clean home" "$(grep -cE '^[^#]*cp -a --parents /home/candidate .*/usr/share/sim/clean/$' "images/$name/Dockerfile")" "1"
done

echo "clean machines: $PASS passed, $FAIL failed"
[ "$FAIL" = 0 ]
