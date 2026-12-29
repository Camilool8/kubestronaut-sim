#!/usr/bin/env bash
# A multiple-choice exam needs no cluster. Runs the real boot script and the
# real instance entrypoint, with their absolute paths moved into a temp
# directory and `kind`, `kubectl` and `docker` stubbed: the real ones need a
# dockerd.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$PWD

PASS=0
FAIL=0

ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/opt"

# `kind create` fails on purpose. Reaching it is all the hands-on case has to
# prove, and a failure ends that boot there.
cat > "$tmp/bin/kind" <<'EOF'
#!/usr/bin/env bash
echo "$*" >> "$CALLS"
case "$1 $2" in
  "get clusters") [ -z "${CLUSTERS:-}" ] || printf '%s\n' $CLUSTERS ;;
  "create cluster") exit 1 ;;
esac
EOF
printf '#!/usr/bin/env bash\necho "kubectl $*" >> "$CALLS"\n' > "$tmp/bin/kubectl"
printf '#!/usr/bin/env bash\n' > "$tmp/bin/docker"
printf '#!/usr/bin/env bash\nexec /bin/sleep 0.1\n' > "$tmp/bin/sleep"
chmod +x "$tmp/bin/"*

relocate() { sed -e "s#/shared#$tmp/shared#g" -e "s#/banks/#$root/banks/#g" \
  -e "s#/opt/sim/#$tmp/opt/#g" -e "s#/var/lib/docker#$tmp/dind#g" \
  -e "s#/run/instance-idle#$tmp/idle#g" "$1"; }
relocate images/k8s-env/bootstrap.sh > "$tmp/bootstrap.sh"
relocate images/k8s-env/phase.sh > "$tmp/opt/phase.sh"
relocate images/instance/entrypoint.sh > "$tmp/entrypoint.sh"
cp images/k8s-env/kind-config.yaml "$tmp/opt/"
echo node:test > "$tmp/opt/node-image"

boot() { # bank, clusters that already exist
  rm -rf "$tmp/shared" "$tmp/dind"
  mkdir -p "$tmp/shared" "$tmp/dind"
  : > "$tmp/calls"
  printf '%s' "$1" > "$tmp/shared/bank"
  CALLS="$tmp/calls" CLUSTERS="${2:-}" PATH="$tmp/bin:$PATH" \
    bash "$tmp/bootstrap.sh" > "$tmp/out" 2>&1 &
  within 15 $!
}
# The exit status of a background process, or "timeout" once it has had its
# time: a boot that goes looking for a cluster waits minutes for one.
within() { # seconds, pid
  local pid=$2 status=0 end=$((SECONDS + $1))
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$SECONDS" -ge "$end" ]; then
      kill "$pid"
      wait "$pid" 2>/dev/null
      echo timeout
      return
    fi
    /bin/sleep 0.1
  done
  wait "$pid" || status=$?
  echo "$status"
}
called() { grep -c "$1" "$tmp/calls"; }
state() { jq -r .state "$tmp/shared/boot.json" 2>/dev/null; }
have() { [ -e "$tmp/shared/$1" ] && echo yes || echo no; }

ok "mcq: the boot succeeds"          "$(boot kcna-mock)" "0"
ok "mcq: no cluster is created"      "$(called '^create cluster')" "0"
ok "mcq: nothing is sent to an API"  "$(called '^kubectl')" "0"
ok "mcq: the boot reports ready"     "$(state)" "ready"
ok "mcq: the ready marker is there"  "$(have ready)" "yes"
ok "mcq: the ssh key is there"       "$(have ssh/id_ed25519.pub)" "yes"
ok "mcq: the desktop has its notice" "$(grep -c 'multiple-choice exam' "$tmp/shared/exam/motd" 2>/dev/null)" "1"

# Switching to a multiple-choice exam leaves the hands-on cluster behind, and
# switching back always builds a new one, so nothing can use it again.
ok "leftovers: the boot succeeds"         "$(boot kcna-mock 'sim aux-etcd')" "0"
ok "leftovers: the main cluster goes"     "$(called '^delete cluster --name sim$')" "1"
ok "leftovers: the question's goes too"   "$(called '^delete cluster --name aux-etcd$')" "1"
ok "leftovers: no cluster is created"     "$(called '^create cluster')" "0"

boot ckad-mock-01 >/dev/null
ok "hands-on: a cluster is still created" "$(called '^create cluster')" "1"
ok "hands-on: a failed create is not ready" "$(have ready)" "no"

# The instances have no restart policy, so one that gave up stays stopped, and
# the next switch to a hands-on exam fails when it cannot run its clean-up
# inside it.
waits() { # bank
  rm -rf "$tmp/shared"
  mkdir -p "$tmp/shared"
  printf '%s' "$1" > "$tmp/shared/bank"
  INSTANCE_WAIT_BUDGET=1 PATH="$tmp/bin:$PATH" bash "$tmp/entrypoint.sh" > "$tmp/out" 2>&1 &
  within 4 $!
}
idle() { [ -e "$tmp/idle" ] && echo idle || echo busy; }
ok "instance: waits for as long as the exam is multiple choice" "$(waits kcna-mock)" "timeout"
ok "instance: is healthy while it has nothing to do"            "$(idle)" "idle"
ok "instance: gives up on a hands-on cluster that never comes"  "$(waits ckad-mock-01)" "1"
ok "instance: is not healthy while its cluster is missing"      "$(idle)" "busy"

echo "mcq-boot: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
