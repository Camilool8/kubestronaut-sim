#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
CLUSTER=${AUX_CREATE_CLUSTER:?AUX_CREATE_CLUSTER required}
WORKERS=${AUX_CREATE_WORKERS:-0}
K8S_VERSION=${AUX_CREATE_K8S_VERSION:-}
CNI=${AUX_CREATE_CNI:-}

args=(create cluster --name "$CLUSTER" --workers "$WORKERS" --kernel full --no-lb --no-metrics --no-storage)
if [ -n "$K8S_VERSION" ]; then
  args+=(--k8s-version "$K8S_VERSION")
fi
if [ -n "$CNI" ]; then
  args+=(--cni "$CNI")
fi

kiac "${args[@]}"

prov_args=()
if [ "$CLUSTER" = "aux-upgrade" ]; then
  prov_args+=(--upgrade-node)
fi

nodes=$(kiac get nodes --name "$CLUSTER" 2>/dev/null | awk 'NR>1 {print $1}' | grep '^kiac-' || true)
if [ -z "$nodes" ]; then
  nodes=$(container ls --all --format json | python3 -c '
import json, sys
prefix = sys.argv[1]
data = json.load(sys.stdin)
for item in data if isinstance(data, list) else []:
    cid = (item.get("configuration") or {}).get("id") or item.get("id") or ""
    if cid.startswith(prefix):
        print(cid)
' "kiac-${CLUSTER}-" 2>/dev/null || true)
fi

for node in $nodes; do
  bash "${ROOT}/scripts/kiac-node-provision.sh" "$node" ${prov_args[@]+"${prov_args[@]}"}
done
