#!/usr/bin/env bash
# What a release builds and what it carries over from the last one. Runs the
# real .github/scripts/image-plan.py in a throwaway repository, with `docker`
# stubbed to answer for the registry.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$PWD
plan=$root/.github/scripts/image-plan.py

PASS=0
FAIL=0
ok() {
  if [ "$2" = "$3" ]; then PASS=$((PASS+1));
  else echo "FAIL: $1 — got '$2', want '$3'"; FAIL=$((FAIL+1)); fi
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/repo"

# $ARCHES is what the registry holds for every image, $BUILT when it was made.
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
[ -n "${ARCHES:-}" ] || exit 1
out=
for a in $ARCHES; do out="$out${out:+,}\"linux/$a\":{\"architecture\":\"$a\",\"created\":\"$BUILT\"}"; done
echo "{$out}"
STUB
chmod +x "$tmp/bin/docker"

cd "$tmp/repo" || exit 1
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
git init -q
git config user.name t
git config user.email t@example.invalid
mkdir -p ui hub facilitator conductor proxy banks images/k8s-env images/instance images/desktop images/banks deploy/helm/kubestronaut-sim
for d in ui hub facilitator conductor proxy banks images/k8s-env images/instance images/desktop images/banks; do echo 1 > $d/f; done
echo "version: 0.1.0" > deploy/helm/kubestronaut-sim/Chart.yaml
commit() { git add -A && git commit -qm "$1"; }
commit one

now=$(python3 -c 'import datetime as d; print(d.datetime.now(d.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.123456789Z"))')
old=$(python3 -c 'import datetime as d; print((d.datetime.now(d.timezone.utc)-d.timedelta(days=40)).strftime("%Y-%m-%dT%H:%M:%SZ"))')
field() { # which, then the arguments of the script
  local which=$1; shift
  PATH="$tmp/bin:$PATH" python3 "$plan" "$@" 2>"$tmp/why" | sed -n "s/^$which=//p"
}
built() { field built "$@" | jq -r 'join(" ")'; }
reused() { field reuse "$@" | jq -r 'map(.image) | sort | join(" ")'; }
all="banks conductor desktop docs-proxy facilitator hub instance k8s-env"
export ARCHES="amd64 arm64" BUILT=$now

git tag v0.1.0
ok "the first release builds everything" "$(built v0.1.0)" "$all"

echo "version: 0.1.1" > deploy/helm/kubestronaut-sim/Chart.yaml
echo 2 > conductor/f
commit two
git tag v0.1.1
ok "what changed is built, and what shows the version" "$(built v0.1.1)" "conductor facilitator hub"
ok "the rest is carried over"        "$(reused v0.1.1)" "banks desktop docs-proxy instance k8s-env"
ok "carried over from the last tag"  "$(field reuse v0.1.1 | jq -r '[.[].from] | unique | join(" ")')" "v0.1.0"
ok "every built image gets both processor types" \
  "$(field matrix v0.1.1 | jq -r '.include | map("\(.image)/\(.arch)/\(.runner)") | map(select(startswith("hub"))) | join(" ")')" \
  "hub/amd64/ubuntu-latest hub/arm64/ubuntu-24.04-arm"
ok "a rebuild can be asked for" "$(built v0.1.1 --rebuild)" "$all"
ok "an image published for one processor type is built" "$(ARCHES=amd64 built v0.1.1)" "$all"
ok "an image that was never published is built" "$(ARCHES='' built v0.1.1)" "$all"
ok "an old image is built again"     "$(BUILT=$old built v0.1.1)" "$all"
grep -q '40 days old' "$tmp/why"; ok "and the reason is given" "$?" "0"

# The real tree: every path the script watches exists, every Pod image of the
# chart is published, and each Dockerfile takes nothing from outside its paths.
cd "$root" || exit 1
python3 -I - "$plan" <<'PY'
import importlib.util, os, re, sys
spec = importlib.util.spec_from_file_location("plan", sys.argv[1])
plan = importlib.util.module_from_spec(spec); spec.loader.exec_module(plan)
bad = []
for name, (context, dockerfile, paths) in plan.IMAGES.items():
    bad += [f"{name}: {p} does not exist" for p in [context, dockerfile, *paths] if not os.path.exists(p)]
    if not any(dockerfile.startswith(p) for p in paths):
        bad.append(f"{name}: a change to {dockerfile} would not rebuild it")
    for line in open(dockerfile):
        m = re.match(r"COPY (?!--from)(?:--\S+ )*(.+)", line)
        if not m:
            continue
        for src in m.group(1).split()[:-1]:
            full = os.path.normpath(os.path.join(context, src))
            if not any(full == p or full.startswith(p + "/") for p in paths):
                bad.append(f"{name}: copies {full}, and a change to it would not rebuild it")
need = {"hub"}
for pod in ("session-pod.yaml", "session-pod-mcq.yaml"):
    text = open("deploy/helm/kubestronaut-sim/files/" + pod).read()
    need |= set(re.findall(r"image: cjoga/kubestronaut-sim-([a-z0-9-]+):", text))
bad += [f"{n}: the chart runs it and no release publishes it" for n in sorted(need - set(plan.IMAGES))]
print("\n".join(bad))
sys.exit(bool(bad))
PY
ok "the real images and their sources agree" "$?" "0"

echo "image-plan: ${PASS} passed, ${FAIL} failed"
[ "$FAIL" -eq 0 ]
