#!/usr/bin/env bash
# _aux_kind_create against a stub `kind` on PATH: the real one needs a dockerd.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
. banks/_lib/aux-cluster.sh

PASS=0
FAIL=0

ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"

# Fails its first $KIND_FAILS creates the way kind v0.32 does when kubeadm init
# loses the race against a slow API server: kind's ERROR line, kubeadm's own
# error line, then a Go stack trace long enough to push both out of a 500-char
# tail.
cat > "$tmp/bin/kind" <<'EOF'
#!/usr/bin/env bash
echo "$1" >> "$KIND_CALLS"
[ "$1" = create ] || exit 0
n=$(grep -c '^create$' "$KIND_CALLS")
if [ "$n" -le "$KIND_FAILS" ]; then
  echo "ERROR: failed to create cluster: failed to init node with kubeadm: exit status 1"
  echo "error: error execution phase wait-control-plane: cannot obtain client without bootstrap"
  for _ in $(seq 1 20); do
    printf 'github.com/spf13/cobra.(*Command).ExecuteC\n\tgithub.com/spf13/cobra@v1.10.0/command.go:1148\n'
  done
  exit 1
fi
echo "Creating cluster ... done"
EOF
chmod +x "$tmp/bin/kind"

run() {
  : > "$tmp/calls"
  KIND_FAILS=$1 KIND_CALLS="$tmp/calls" PATH="$tmp/bin:$PATH" \
    _aux_kind_create aux-test --config /dev/null > "$tmp/out" 2>&1
  echo $?
}
creates() { grep -c '^create$' "$tmp/calls"; }
deletes() { grep -c '^delete$' "$tmp/calls"; }

# q29 publishes its second machine on 2216, so join keeps 2215.
ok "join: reserved ssh port" "$(_aux_default_ssh_port join)" "2215"

ok "first try: succeeds"        "$(run 0)" "0"
ok "first try: one create"      "$(creates)" "1"
ok "first try: nothing deleted" "$(deletes)" "0"

ok "one failure: succeeds on the retry" "$(run 1)" "0"
ok "one failure: two creates"           "$(creates)" "2"
ok "one failure: the failed one is deleted first" "$(deletes)" "1"

ok "two failures: gives up"         "$(run 2)" "1"
ok "two failures: no third attempt" "$(creates)" "2"
# The conductor reports the last 500 characters of a failed setup.sh. kubeadm's
# reason has to be inside them, not above a stack trace.
last=$(tail -c 500 "$tmp/out")
case "$last" in
  *"error execution phase wait-control-plane"*) PASS=$((PASS+1)) ;;
  *) echo "FAIL: two failures: kubeadm's error is not in the reported tail"; FAIL=$((FAIL+1)) ;;
esac

# A cluster left from an earlier seed is kept when its API answers, and dropped
# when it does not: the candidate was root on it.
cat > "$tmp/bin/kind" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$KIND_CALLS"
case "$1 $2" in
  # One write per name, as the real one does: a reader that leaves after the
  # name it looked for makes the next write fail.
  "get clusters")   while read -r c; do echo "$c"; sleep 0.05; done < "$KIND_CLUSTERS" ;;
  "get nodes")      echo "$4-control-plane" ;;
  "get kubeconfig") [ "$API" = no-admin-conf ] && { echo "ERROR: admin.conf: No such file" >&2; exit 1; }
                    echo "kind: Config" ;;
  "delete cluster") : > "$KIND_CLUSTERS" ;;
esac
STUB
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker $1" >> "$KIND_CALLS"
[ "$1" = inspect ] && echo "$NODE_RUNNING"
exit 0
STUB
cat > "$tmp/bin/kubectl" <<'STUB'
#!/usr/bin/env bash
[ "$API" = up ]
STUB
chmod +x "$tmp/bin/docker" "$tmp/bin/kubectl"

keep() { # clusters, node running, api -> the clusters that are left
  : > "$tmp/calls"
  printf '%s' "$1" > "$tmp/clusters"
  NODE_RUNNING=$2 API=$3 AUX_ANSWER_WAIT=1 KIND_CALLS="$tmp/calls" KIND_CLUSTERS="$tmp/clusters" \
    PATH="$tmp/bin:$PATH" bash -c 'set -euo pipefail; . banks/_lib/aux-cluster.sh; _aux_keep_or_drop aux-test' \
    > "$tmp/out" 2>&1 || return
  tr '\n' ' ' < "$tmp/clusters"
}

ok "it answers: kept"                "$(keep $'sim\naux-test\n' true up)" "sim aux-test "
ok "it answers: not started again"   "$(grep -c '^docker start' "$tmp/calls")" "0"
ok "it was stopped: started"         "$(keep $'aux-test\n' false up; grep -c '^docker start' "$tmp/calls")" "aux-test 1"
ok "no API: dropped"                 "$(keep $'aux-test\n' true down)" ""
ok "no API: says so"                 "$(grep -c 'does not answer' "$tmp/out")" "1"
ok "control plane reset: dropped"    "$(keep $'aux-test\n' true no-admin-conf)" ""
ok "no API, more clusters after it"  "$(keep $'aux-test\nsim\n' true down)" ""
ok "no such cluster: nothing to do"  "$(keep $'sim\n' true down; grep -c '^delete' "$tmp/calls")" "sim 0"

# Under pipefail such a pipe fails now and then, and "is it there?" becomes "no".
ok "nobody stops reading kind halfway" \
  "$(grep -rnE 'kind get [a-z]+[^|]*\| *(grep -[a-zA-Z]*q|head)' banks images | grep -cv ':[0-9]*: *#')" "0"

# The boot's own questions about its cluster, up to the line that empties the etcd
# directory for a new one. That line is for a cluster that is not there, or whose
# data is gone already. It must not be reached because a tool could not answer.
{ sed -n '/^clusters=/,/^  find .*-delete$/p' images/k8s-env/bootstrap.sh; echo 'fi'; } > "$tmp/boot.sh"
ok "the piece of the boot ends where it should" "$(tail -2 "$tmp/boot.sh" | grep -c -- '-delete$')" "1"
cat > "$tmp/bin/kind" <<'EOF'
#!/usr/bin/env bash
[ "$KIND" = ok ] || exit 1
[ "$1 $2" != "get clusters" ] || printf '%s' "$CLUSTERS"
EOF
cat > "$tmp/bin/docker" <<'EOF'
#!/usr/bin/env bash
case "$DOCKER $1" in
  fails*) exit 1 ;;
  "gone inspect"|"no-inspect inspect") exit 1 ;;
  "gone ps") ;;
  # Only a question that also finds a stopped control plane gets an answer.
  *ps) [ "$*" != 'ps -aq --filter name=^sim-control-plane$' ] || echo c0ffee ;;
  "ok inspect") echo "$ETCD_DIR" ;;
  "old inspect") echo ;;
esac
EOF
chmod +x "$tmp/bin/kind" "$tmp/bin/docker"
# Prints whether the boot stopped, and what is left of the data.
boot() {
  local dir end=went-on
  dir=$(mktemp -d "$tmp/etcd.XXXXXX"); echo data > "$dir/member"
  KIND=$1 CLUSTERS=$2 DOCKER=$3 ETCD_DIR=$dir PATH="$tmp/bin:$PATH" etcd_dir=$dir bash -c \
    'set -Eeuo pipefail; trap : ERR; detail() { :; }; . "$0"' "$tmp/boot.sh" > "$tmp/out" 2>&1 || end=stopped
  echo "$end $(ls "$dir")"
}
ok "boot: its cluster is there"             "$(boot ok $'sim\n' ok)"       "went-on member"
ok "boot: no cluster yet"                   "$(boot ok '' ok)"             "went-on "
ok "boot: the data was not kept"            "$(boot ok $'sim\n' old)"      "went-on "
ok "boot: the control plane is gone"        "$(boot ok $'sim\n' gone)"     "went-on "
ok "boot: kind cannot answer"               "$(boot fails $'sim\n' ok)"    "stopped member"
ok "boot: docker cannot answer"             "$(boot ok $'sim\n' fails)"    "stopped member"
ok "boot: docker cannot say where the data is" "$(boot ok $'sim\n' no-inspect)" "stopped member"

echo "aux-cluster: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
