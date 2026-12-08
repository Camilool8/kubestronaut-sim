#!/usr/bin/env bash
set -Eeuo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
STATE_DIR=${SIM_KIAC_DIR:-"${ROOT}/.sim-kiac"}
SHARED_DIR="${STATE_DIR}/shared"
PKG_DIR="${SHARED_DIR}/.pkg"

export BOOT_FILE="${SHARED_DIR}/boot.json"
export BOOT_TOTAL_PHASES=8

# shellcheck source=../images/k8s-env/phase.sh
. "${ROOT}/images/k8s-env/phase.sh"
trap 'boot_failed "step failed: ${BASH_COMMAND} (exit $?)"' ERR

MODE="boot"
for arg in "$@"; do
  case "$arg" in
    --idle) MODE="idle" ;;
    --recreate) MODE="recreate" ;;
  esac
done

mkdir -p "${SHARED_DIR}/ssh" "${SHARED_DIR}/exam"

write_shared() {
  cat > "$1.tmp" && mv "$1.tmp" "$1"
}

if [ ! -f "${SHARED_DIR}/ssh/id_ed25519" ]; then
  keytmp=$(mktemp -d "${SHARED_DIR}/ssh/.keygen.XXXXXX")
  ssh-keygen -t ed25519 -N '' -f "${keytmp}/id_ed25519" -q
  mv "${keytmp}/id_ed25519" "${SHARED_DIR}/ssh/id_ed25519"
  mv "${keytmp}/id_ed25519.pub" "${SHARED_DIR}/ssh/id_ed25519.pub"
  rmdir "${keytmp}"
fi

# Wait until sim-k8s-env has exported the staged manifests/binaries to /shared/.pkg.
wait_pkg_deadline=$((SECONDS + 120))
until [ -f "${PKG_DIR}/calico.yaml" ] && [ -f "${PKG_DIR}/ingress-nginx.yaml" ]; do
  if [ "$SECONDS" -ge "$wait_pkg_deadline" ]; then
    boot_failed "sim-k8s-env did not stage manifests into ${PKG_DIR} within 120s"
    exit 1
  fi
  sleep 1
done

phase runtime "Checking the kiac runtime" 1
phase helm-repo "Publishing the local Helm repository" 2

selected=""
if [ -s "${SHARED_DIR}/bank" ]; then
  selected=$(cat "${SHARED_DIR}/bank")
elif [ -n "${BANK:-}" ]; then
  selected="$BANK"
fi

if [ "$MODE" = "idle" ] || [ -z "$selected" ]; then
  boot_idle
  exit 0
fi

BANK="$selected"
export BANK
BANK_DIR="${ROOT}/banks/${BANK}"
[ -f "${BANK_DIR}/exam.yaml" ] || { boot_failed "no exam.yaml in ${BANK_DIR}"; exit 1; }
[ -f "${SHARED_DIR}/bank" ] || printf '%s' "${BANK}" | write_shared "${SHARED_DIR}/bank"

rm -f "${SHARED_DIR}/ready"

helper_yq() {
  container exec sim-k8s-env yq "$@"
}

helper_kubectl() {
  KUBECONFIG="${SHARED_DIR}/kubeconfig" kubectl "$@"
}

kiac_cluster_exists() {
  local name=$1
  kiac get clusters -o json 2>/dev/null | python3 -c '
import json, sys
target = sys.argv[1]
try:
    data = json.load(sys.stdin)
except Exception:
    data = []
for item in data if isinstance(data, list) else []:
    n = item.get("name") if isinstance(item, dict) else item
    if n == target:
        sys.exit(0)
sys.exit(1)
' "$name"
}

kiac_cluster_nodes() {
  local name=$1
  container ls --all --format json 2>/dev/null | python3 -c '
import json, sys
prefix = "kiac-" + sys.argv[1] + "-"
try:
    data = json.load(sys.stdin)
except Exception:
    data = []
nodes = []
for item in data if isinstance(data, list) else []:
    cid = (item.get("configuration") or {}).get("id") or item.get("id") or ""
    if cid.startswith(prefix):
        nodes.append(cid)
for n in sorted(set(nodes)):
    print(n)
' "$name"
}

refresh_bridge_maps() {
  local tok url
  if [ -s "${SHARED_DIR}/bridge-token" ] && [ -s "${SHARED_DIR}/bridge-url" ]; then
    tok=$(cat "${SHARED_DIR}/bridge-token")
    url=$(cat "${SHARED_DIR}/bridge-url")
    curl -fsS -X POST -H "Authorization: Bearer ${tok}" -H "Content-Type: application/json" \
      -d '{"op":"refresh_hosts"}' "${url}/v1/kiac" >/dev/null 2>&1 || true
  fi
}

exam_type=$(helper_yq -r '.spec.examType // "hands-on"' "/banks/${BANK}/exam.yaml") || exam_type="hands-on"

# MCQ banks need no Kubernetes cluster.
if [ "$exam_type" = "mcq" ]; then
  phase create-cluster "Preparing environment" 3
  phase api-server "Skipping cluster for MCQ bank" 4
  phase cni "Skipping CNI for MCQ bank" 5
  phase ingress "Skipping ingress for MCQ bank" 6
  phase seed "Preparing the exam content" 7
  detail "no cluster seeding for a multiple-choice bank"
  title=$(helper_yq -r '.metadata.title' "/banks/${BANK}/exam.yaml") || title="$BANK"
  {
    echo "=============================================================="
    echo " ${title}"
    echo "=============================================================="
    echo " This is a multiple-choice exam: answer in the question panel."
    echo " The desktop is not needed for this bank."
    echo "=============================================================="
  } | write_shared "${SHARED_DIR}/exam/motd"
  phase finalize "Finishing up" 8
  touch "${SHARED_DIR}/ready"
  boot_ready
  exit 0
fi

nodes=$(helper_yq -r '.spec.environment.nodes // 2' "/banks/${BANK}/exam.yaml") || nodes=2
case "$nodes" in
  ''|*[!0-9]*|0) boot_failed "spec.environment.nodes must be a positive integer, got '${nodes}'"; exit 1 ;;
esac

addons=$(helper_yq -r '.spec.environment.addons // [] | .[]' "/banks/${BANK}/exam.yaml") || addons=""
for addon in $addons; do
  case "$addon" in
    gateway-api) ;;
    *) boot_failed "spec.environment.addons: unknown addon '${addon}' (only gateway-api is recognized)"; exit 1 ;;
  esac
done

phase create-cluster "Creating the Kubernetes cluster" 3
if [ "$MODE" = "recreate" ]; then
  rm -f "${SHARED_DIR}"/.seeded-*
  for c in $(kiac get clusters -o json 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    data = []
for item in data if isinstance(data, list) else []:
    n = item.get("name") if isinstance(item, dict) else item
    if n and (n == "sim" or n.startswith("aux-")):
        print(n)
' 2>/dev/null || true); do
    echo "deleting existing kiac cluster ${c}..."
    kiac delete cluster --name "$c" >/dev/null 2>&1 || true
  done
fi

created=0
workers=$((nodes - 1))
if ! kiac_cluster_exists sim; then
  echo "creating a ${nodes}-node kiac cluster (${workers} worker(s))..."
  # Host ports (8081, 8443, 30080-30082) are forwarded by kiac-bridge.py rather
  # than `container -p` because apple/container 1.7.x resets loopback -p streams.
  kiac create cluster --name sim \
    --workers "$workers" \
    --cni none \
    --kernel full \
    --no-lb \
    --no-metrics \
    --k8s-version 1.37
  created=1
else
  echo "resuming existing sim kiac cluster..."
  kiac resume cluster --name sim
fi

kiac get kubeconfig --name sim | write_shared "${SHARED_DIR}/kubeconfig"

cluster_nodes=$(kiac_cluster_nodes sim) || cluster_nodes=""
for n in $cluster_nodes; do
  bash "${ROOT}/scripts/kiac-node-provision.sh" "$n"
done

# Write logical-to-kiac node name mapping so bank helpers resolve either topology.
{
  printf 'sim-control-plane kiac-sim-control-plane\n'
  i=1
  while [ "$i" -le "$workers" ]; do
    if [ "$i" -eq 1 ]; then
      printf 'sim-worker kiac-sim-worker-1\n'
    else
      printf 'sim-worker%s kiac-sim-worker-%s\n' "$i" "$i"
    fi
    i=$((i + 1))
  done
  printf 'aux-sched-control-plane kiac-aux-sched-control-plane\n'
  printf 'aux-cni-control-plane kiac-aux-cni-control-plane\n'
  printf 'aux-upgrade-control-plane kiac-aux-upgrade-control-plane\n'
  printf 'aux-etcd-control-plane kiac-aux-etcd-control-plane\n'
} | write_shared "${SHARED_DIR}/node-map"

refresh_bridge_maps

phase api-server "Waiting for the API server" 4
for i in $(seq 1 60); do
  helper_kubectl get --raw /readyz >/dev/null 2>&1 && break
  [ "$i" -eq 60 ] && { boot_failed "API server not ready after 180s"; exit 1; }
  sleep 3
done

node_has_image() {
  local node=$1 img=$2 out
  out=$(container exec "$node" ctr -n k8s.io images ls -q 2>/dev/null || true)
  printf '%s\n' "$out" | grep -qx -- "$img" && return 0
  printf '%s\n' "$out" | grep -qx -- "docker.io/${img}" && return 0
  case "$img" in
    */*) return 1 ;;
    *) printf '%s\n' "$out" | grep -qx -- "docker.io/library/${img}" ;;
  esac
}

load_image_into_sim() {
  local img=$1 node attempt
  for node in $cluster_nodes; do
    if node_has_image "$node" "$img"; then
      continue
    fi
    detail "downloading ${img}"
    for attempt in 1 2 3; do
      if container exec "$node" crictl pull "$img" >/dev/null 2>&1; then
        break
      fi
      [ "$attempt" = "3" ] && container exec "$node" crictl pull "$img" >/dev/null
      sleep $((attempt * 2))
    done
  done
}

preload_manifest_images() {
  local manifest=$1 img raw_imgs imgs
  raw_imgs=$(container exec sim-k8s-env yq -r '[.. | select(has("image")) | .image] | .[]' "$manifest" 2>/dev/null || true)
  imgs=$(printf '%s\n' "$raw_imgs" | { sort -u || true; })
  for img in $imgs; do
    [ -n "$img" ] || continue
    load_image_into_sim "$img"
  done
}

preload_bank_images() {
  [ -f "${ROOT}/images/k8s-env/preload.txt" ] || return 0
  local img
  while read -r img; do
    case "$img" in ''|\#*) continue ;; esac
    load_image_into_sim "$img"
  done < "${ROOT}/images/k8s-env/preload.txt"
}

pin_to_control_plane() {
  local ns=$1 deploy=$2 cp_node="kiac-sim-control-plane"
  helper_kubectl -n "$ns" patch deployment "$deploy" -p "{
    \"spec\": {\"template\": {\"spec\": {
      \"nodeSelector\": {\"kubernetes.io/hostname\": \"${cp_node}\"},
      \"tolerations\": [{\"key\": \"node-role.kubernetes.io/control-plane\",
                       \"operator\": \"Exists\", \"effect\": \"NoSchedule\"}]
    }}}
  }"
  helper_kubectl -n "$ns" rollout status "deployment/${deploy}" --timeout=180s
}

phase cni "Installing the pod network" 5
echo "installing Calico (NetworkPolicy enforcement)..."
preload_manifest_images /opt/sim/calico.yaml
helper_kubectl label node kiac-sim-control-plane ingress-ready=true --overwrite
preload_manifest_images /opt/sim/ingress-nginx.yaml
# Apple vmnet drops raw IPIP (IP protocol 4) packets between VM nodes, while UDP
# VXLAN succeeds across nodes and preserves BIRD readiness probes cleanly.
calico_kiac="${PKG_DIR}/.calico-kiac.yaml"
python3 - "${PKG_DIR}/calico.yaml" "$calico_kiac" <<'PY'
import sys
src, dst = sys.argv[1], sys.argv[2]
text = open(src, encoding="utf-8").read()
ipip_old = '- name: CALICO_IPV4POOL_IPIP\n              value: "Always"'
vxlan_old = '- name: CALICO_IPV4POOL_VXLAN\n              value: "Never"'
assert ipip_old in text and vxlan_old in text, "unexpected calico.yaml IPPool env block"
text = text.replace(ipip_old, '- name: CALICO_IPV4POOL_IPIP\n              value: "Never"', 1)
text = text.replace(vxlan_old, '- name: CALICO_IPV4POOL_VXLAN\n              value: "Always"', 1)
open(dst, "w", encoding="utf-8").write(text)
PY
helper_kubectl apply -f "$calico_kiac"

cni_state() {
  local ds unknown
  ds=$(helper_kubectl -n kube-system get daemonset calico-node \
    -o jsonpath='{.status.desiredNumberScheduled} {.status.numberReady}' 2>/dev/null) || ds=""
  unknown=$(helper_kubectl get nodes \
    -o jsonpath='{range .items[*]}{.status.conditions[?(@.type=="Ready")].status}{"\n"}{end}' 2>/dev/null \
    | { grep -c '^Unknown$' || true; })
  printf '%s %s' "${ds:-0 0}" "${unknown:-0}"
}

cni_ok=''
cni_started=$(date +%s)
while :; do
  read -r cni_desired cni_ready cni_unknown <<<"$(cni_state)"
  if [ "${cni_desired:-0}" -gt 0 ] && [ "${cni_ready:-0}" -gt 0 ] \
     && [ $(( cni_ready + cni_unknown )) -ge "${cni_desired:-0}" ]; then
    cni_ok=1
    break
  fi
  [ "$(( $(date +%s) - cni_started ))" -ge 300 ] && break
  sleep 5
done
if [ -z "$cni_ok" ]; then
  boot_failed "the pod network did not come up on every node that is up (${cni_ready}/${cni_desired})"
  exit 1
fi

if ! helper_kubectl wait --for=condition=Ready nodes --all --timeout=180s; then
  echo "warning: not every node reported Ready — a drawn question may have disabled one on purpose"
fi

pin_to_control_plane local-path-storage local-path-provisioner

phase ingress "Installing the ingress controller" 6
helper_kubectl apply -f "${PKG_DIR}/ingress-nginx.yaml"
helper_kubectl -n ingress-nginx wait --for=condition=Available deployment/ingress-nginx-controller --timeout=300s

if printf '%s\n' "$addons" | grep -qx 'gateway-api'; then
  if helper_kubectl get gatewayclass sim >/dev/null 2>&1; then
    echo "gateway-api addon already installed; skipping"
  else
    detail "installing the Gateway API controller"
    while read -r img; do
      [ -n "$img" ] && load_image_into_sim "${img%%@*}"
    done < "${PKG_DIR}/gateway-images.txt"
    helper_kubectl apply --server-side --force-conflicts -f "${PKG_DIR}/gateway-api-crds.yaml"
    helper_kubectl apply --server-side --force-conflicts -f "${PKG_DIR}/ngf-crds.yaml"
    helper_kubectl wait --for=condition=Established --timeout=60s \
      crd/gatewayclasses.gateway.networking.k8s.io \
      crd/gateways.gateway.networking.k8s.io \
      crd/httproutes.gateway.networking.k8s.io \
      crd/nginxproxies.gateway.nginx.org \
      crd/nginxgateways.gateway.nginx.org
    helper_kubectl apply -f "${PKG_DIR}/ngf.yaml"
  fi
  pin_to_control_plane nginx-gateway nginx-gateway
  helper_kubectl wait --for=condition=Accepted gatewayclass/sim --timeout=120s
fi

exam_length=$(helper_yq -r '.spec.examLength // 0' "/banks/${BANK}/exam.yaml") || exam_length=0
pool_size=$(helper_yq -r '.spec.questions | length' "/banks/${BANK}/exam.yaml") || pool_size=0
pooled=0
if [ "$exam_length" -gt 0 ] && [ "$exam_length" -lt "$pool_size" ]; then
  pooled=1
fi

if [ "$created" != "1" ] && [ -f "${SHARED_DIR}/.seeded-${BANK}" ]; then
  phase seed "Preparing the exam content" 7
  echo "existing cluster resumed; skipping seed"
elif [ "$pooled" = "1" ]; then
  phase seed "Preloading the exam images" 7
  preload_bank_images
  touch "${SHARED_DIR}/.seeded-${BANK}"
  detail "questions are set up when you start an attempt"
else
  phase seed "Setting up the exam questions" 7
  preload_bank_images
  qids=$(helper_yq -r '.spec.questions[].id' "/banks/${BANK}/exam.yaml") || qids=""
  total=$(printf '%s\n' "$qids" | { grep -c . || true; })
  n=0
  for qid in $qids; do
    n=$((n + 1))
    detail "question ${n} of ${total}"
    container exec sim-k8s-env env KUBECONFIG=/shared/kubeconfig bash "/banks/${BANK}/${qid}/setup.sh"
  done
  touch "${SHARED_DIR}/.seeded-${BANK}"
fi

title=$(helper_yq -r '.metadata.title' "/banks/${BANK}/exam.yaml") || title="$BANK"
insts=$(helper_yq -r '.spec.instances[].name' "/banks/${BANK}/exam.yaml") || insts="instance-1 instance-2"
{
  echo "=============================================================="
  echo " ${title}"
  echo "=============================================================="
  echo " Solve questions on the exam instances:"
  for inst in $insts; do
    echo "   ssh ${inst}"
  done
  echo " Working directories are pre-created at /opt/course/<n>."
  echo " Firefox is limited to the allowlisted documentation sites."
  echo " Runtime: kiac (nodes: kiac-sim-control-plane, kiac-sim-worker-1..)"
  echo " Click any value in the question panel to copy it, then paste"
  echo " here with Ctrl+V."
  echo "=============================================================="
} | write_shared "${SHARED_DIR}/exam/motd"

phase finalize "Finishing up" 8
touch "${SHARED_DIR}/ready"
boot_ready
