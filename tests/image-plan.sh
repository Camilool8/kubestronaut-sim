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

# The registry: one file per published `image:tag`, holding `arch=created`
# words. $REGISTRY_ERROR answers every question with that error instead.
export REG="$tmp/registry"
mkdir -p "$REG"
export ASKED="$tmp/asked"
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
[ "$1 $2 $3" = "buildx imagetools inspect" ] || { echo "unexpected: $*" >&2; exit 2; }
echo "$4" >> "$ASKED"
if [ -n "${REGISTRY_ERROR:-}" ]; then echo "ERROR: $REGISTRY_ERROR" >&2; exit 1; fi
name=${4#docker.io/cjoga/kubestronaut-sim-}
[ -f "$REG/$name" ] || { echo "ERROR: $4: not found" >&2; exit 1; }
out=
for w in $(cat "$REG/$name"); do
  a=${w%%=*}; out="$out${out:+,}\"linux/$a\":{\"architecture\":\"$a\",\"created\":\"${w#*=}\"}"
done
echo "{$out}"
STUB
chmod +x "$tmp/bin/docker"

cd "$tmp/repo" || exit 1
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
git init -q
git config user.name t
git config user.email t@example.invalid
mkdir -p .github/workflows; echo 1 > .github/workflows/release.yml
mkdir -p ui hub facilitator conductor proxy banks images/k8s-env images/instance images/desktop images/banks deploy/helm/kubestronaut-sim
for d in ui hub facilitator conductor proxy banks images/k8s-env images/instance images/desktop images/banks; do echo 1 > $d/f; done
echo "version: 0.1.0" > deploy/helm/kubestronaut-sim/Chart.yaml
commit() { git add -A && git commit -qm "$1"; }
commit one

ago() { python3 -c 'import datetime as d, sys; print((d.datetime.now(d.timezone.utc)-d.timedelta(days=int(sys.argv[1]), hours=1)).strftime("%Y-%m-%dT%H:%M:%S.123456789Z"))' "$1"; }
all="banks conductor desktop docs-proxy facilitator hub instance k8s-env"
publish() { # tag, days since the amd64 build, days since the arm64 one
  local i
  for i in $all; do echo "amd64=$(ago "$2") arm64=$(ago "$3")" > "$REG/$i:$1"; done
}
run() { PATH="$tmp/bin:$PATH" RETRY_SECONDS=0 python3 "$plan" "$@" 2>"$tmp/why"; }
field() { local which=$1; shift; run "$@" | sed -n "s/^$which=//p"; }
built() { field built "$@" | jq -r 'join(" ")'; }
reused() { field reuse "$@" | jq -r 'map("\(.image)@\(.from)") | sort | join(" ")'; }

git tag v0.1.0
ok "the first release builds everything" "$(built v0.1.0)" "$all"
publish v0.1.0 0 0

echo "version: 0.1.1" > deploy/helm/kubestronaut-sim/Chart.yaml
echo 2 > conductor/f
commit two
git tag v0.1.1
kept="banks@v0.1.0 desktop@v0.1.0 docs-proxy@v0.1.0 instance@v0.1.0 k8s-env@v0.1.0"
ok "what changed is built, and what shows the version" "$(built v0.1.1)" "conductor facilitator hub"
ok "the rest is carried over from the last release" "$(reused v0.1.1)" "$kept"
: > "$ASKED"; run v0.1.1 > /dev/null
ok "the registry is not asked about an image that is built anyway" "$(grep -cE 'conductor|facilitator|hub' "$ASKED")" "0"
ok "every built image gets both processor types" \
  "$(field matrix v0.1.1 | jq -r '.include | map("\(.image)/\(.arch)/\(.runner)") | map(select(startswith("hub"))) | join(" ")')" \
  "hub/amd64/ubuntu-latest hub/arm64/ubuntu-24.04-arm"
ok "a rebuild can be asked for" "$(built v0.1.1 --rebuild)" "$all"

# v0.1.1 is still being built, or failed, when v0.1.2 is planned.
echo "version: 0.1.2" > deploy/helm/kubestronaut-sim/Chart.yaml
commit three
git tag v0.1.2
ok "a release with no images yet is looked past" "$(reused v0.1.2)" "$kept"
ok "and what changed since the one before it is built" "$(built v0.1.2)" "conductor facilitator hub"

publish v0.1.1 0 0
ok "the newest release that has the image is the one used" "$(reused v0.1.2)" \
  "banks@v0.1.1 conductor@v0.1.1 desktop@v0.1.1 docs-proxy@v0.1.1 instance@v0.1.1 k8s-env@v0.1.1"
echo "amd64=$(ago 0)" > "$REG/banks:v0.1.1"
ok "one processor type is not enough" "$(reused v0.1.2 | cut -d' ' -f1)" "banks@v0.1.0"

rm "${REG:?}"/*:v0.1.0
ok "never published for both: built" "$(built v0.1.2)" "banks facilitator hub"

publish v0.1.1 21 21
ok "21 days old is still good" "$(built v0.1.2)" "facilitator hub"
publish v0.1.1 22 0
ok "22 days old is built again, even if only one half is" "$(built v0.1.2)" "$all"
grep -q '22 days old' "$tmp/why"; ok "and the reason is given" "$?" "0"

publish v0.1.1 0 0
out=$(REGISTRY_ERROR="429 Too Many Requests" run v0.1.2) && code=0 || code=$?
ok "a registry that does not answer stops the release" "$code $out" "1 "
grep -q '429 Too Many' "$tmp/why"; ok "and says why" "$?" "0"

publish v0.1.2 0 0
ok "nothing changed: nothing is built" "$(built v0.1.3)" ""
echo 2 >> .github/workflows/release.yml
commit four
ok "a change to how images are built builds them all" "$(built v0.1.3)" "$all"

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
    ignore = os.path.normpath(os.path.join(context, ".dockerignore"))
    if os.path.exists(ignore) and not any(ignore == p or ignore.startswith(p + "/") for p in paths):
        bad.append(f"{name}: a change to {ignore} would not rebuild it")
    text = open(dockerfile).read().replace("\\\n", " ")
    if "type=bind" in text:
        bad.append(f"{name}: has a bind mount, which this check cannot read")
    for line in text.splitlines():
        m = re.match(r"(?:COPY|ADD) +(?!--from)(?:--\S+ +)*(.+)", line)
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
