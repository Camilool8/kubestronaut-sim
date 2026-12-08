#!/usr/bin/env bash
set -euo pipefail

HELM_REPO_PORT=${HELM_REPO_PORT:-8879}
HELM_REPO_URL="http://k8s-env:${HELM_REPO_PORT}"
HELM_REPO_STAMP=/shared/helm-repo/.charts-stamp

# Export staged node assets into /shared/.pkg so host-side kiac provisioning
# can copy them into node VMs without extra tools on macOS.
mkdir -p /shared/.pkg /root/.kube
ln -sfn /shared/kubeconfig /root/.kube/config
cp -f /opt/sim/pkg/* /shared/.pkg/ 2>/dev/null || true
cp -f /opt/sim/calico.yaml /opt/sim/ingress-nginx.yaml \
      /opt/sim/gateway-api-crds.yaml /opt/sim/ngf-crds.yaml \
      /opt/sim/ngf.yaml /opt/sim/gateway-images.txt \
      /opt/sim/upgrade-images.txt /shared/.pkg/ 2>/dev/null || true

# Start in-network DNS forwarder backed by /shared/hosts.
python3 /opt/sim/dns.py &

# Package local Helm charts (same fingerprinting scheme as images/k8s-env/start.sh).
charts_fingerprint() {
  {
    printf 'url=%s\n' "${HELM_REPO_URL}"
    helm version --short 2>/dev/null || echo "helm=unknown"
    find /banks/_charts -type f -exec sha256sum {} + 2>/dev/null || true
  } | sort | sha256sum | cut -d' ' -f1
}

mkdir -p /shared/helm-repo
if [ -d /banks/_charts ]; then
  want=$(charts_fingerprint)
  if [ -f /shared/helm-repo/index.yaml ] && [ "$(cat "${HELM_REPO_STAMP}" 2>/dev/null || true)" = "$want" ]; then
    echo "local Helm charts unchanged; reusing the packaged repository"
  else
    echo "packaging local Helm charts..."
    rm -rf /shared/helm-repo
    mkdir -p /shared/helm-repo
    for chart in /banks/_charts/*/; do
      [ -f "${chart}Chart.yaml" ] || continue
      helm package "$chart" -d /shared/helm-repo >/dev/null
    done
    helm repo index /shared/helm-repo --url "${HELM_REPO_URL}"
    printf '%s\n' "$want" > "${HELM_REPO_STAMP}.tmp" && mv "${HELM_REPO_STAMP}.tmp" "${HELM_REPO_STAMP}"
  fi
fi

httpd -p "${HELM_REPO_PORT}" -h /shared/helm-repo
echo "helm repo on :${HELM_REPO_PORT}"

# Sync socat SSH port forwarders from /shared/ssh-forwards (port ip target_port ...)
declare -A FWD_PIDS=()
declare -A FWD_TARGETS=()

sync_forwards() {
  local want_file=/shared/ssh-forwards
  local port ip tport target
  declare -A seen=()

  local content=""
  content=$(cat "$want_file" 2>/dev/null || true)
  if [ -n "$content" ]; then
    while read -r port ip tport _; do
      case "$port" in ''|\#*) continue ;; esac
      [ -n "$ip" ] && [ -n "$tport" ] || continue
      seen["$port"]=1
      target="${ip}:${tport}"
      if [ "${FWD_TARGETS[$port]:-}" != "$target" ] || ! kill -0 "${FWD_PIDS[$port]:-0}" 2>/dev/null; then
        if [ -n "${FWD_PIDS[$port]:-}" ]; then
          kill "${FWD_PIDS[$port]}" 2>/dev/null || true
        fi
        socat "TCP-LISTEN:${port},fork,reuseaddr" "TCP:${target}" &
        FWD_PIDS["$port"]=$!
        FWD_TARGETS["$port"]="$target"
      fi
    done <<< "$content"
  fi

  for port in "${!FWD_PIDS[@]}"; do
    if [ -z "${seen[$port]:-}" ]; then
      kill "${FWD_PIDS[$port]}" 2>/dev/null || true
      unset "FWD_PIDS[$port]" "FWD_TARGETS[$port]"
    fi
  done
}

echo "kiac-helper ready"
while :; do
  sync_forwards || true
  sleep 1
done
