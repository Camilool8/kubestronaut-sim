#!/usr/bin/env bash
set -euo pipefail

# Provision a kiac node VM with sshd, authorized_keys, editors, etcd tools,
# staged calico.yaml, and (for aux-upgrade) v1.37.1 upgrade binaries.

NODE=${1:?usage: kiac-node-provision.sh <node-vm> [--upgrade-node]}
UPGRADE=0
if [ "${2:-}" = "--upgrade-node" ]; then
  UPGRADE=1
fi

ROOT=$(cd "$(dirname "$0")/.." && pwd)
STATE_DIR=${SIM_KIAC_DIR:-"${ROOT}/.sim-kiac"}
SHARED_DIR="${STATE_DIR}/shared"
PKG_DIR="${SHARED_DIR}/.pkg"
PUBKEY="${SHARED_DIR}/ssh/id_ed25519.pub"

[ -s "$PUBKEY" ] || { echo "kiac-node-provision: missing ${PUBKEY}" >&2; exit 1; }

# Install openssh-server, vim, and nano only if not already present on the VM.
if ! container exec "$NODE" sh -c 'command -v sshd >/dev/null 2>&1 && command -v vim >/dev/null 2>&1 && command -v nano >/dev/null 2>&1'; then
  container exec "$NODE" sh -c '
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends openssh-server vim nano
    rm -rf /var/lib/apt/lists/*
  ' >/dev/null
fi

# Configure root SSH key login and ensure sshd is enabled and running.
container exec -i "$NODE" sh -c '
  mkdir -p /root/.ssh /etc/ssh/sshd_config.d /run/sshd
  cat > /root/.ssh/authorized_keys
  chmod 700 /root/.ssh
  chmod 600 /root/.ssh/authorized_keys
  printf "PermitRootLogin prohibit-password\n" > /etc/ssh/sshd_config.d/10-sim.conf
  ssh-keygen -A >/dev/null 2>&1 || true
  if command -v systemctl >/dev/null 2>&1 && systemctl is-system-running >/dev/null 2>&1; then
    (systemctl disable ssh.socket 2>/dev/null || true)
    systemctl enable ssh >/dev/null 2>&1 || true
    systemctl restart ssh >/dev/null 2>&1 || systemctl start ssh >/dev/null 2>&1 || true
  fi
  pgrep -x sshd >/dev/null 2>&1 || /usr/sbin/sshd
' < "$PUBKEY"

# Stage etcdctl, etcdutl, and calico.yaml onto the node VM.
container exec "$NODE" mkdir -p /usr/local/bin /opt/packages
for bin in etcdctl etcdutl; do
  if [ -f "${PKG_DIR}/${bin}" ] && ! container exec "$NODE" test -x "/usr/local/bin/${bin}"; then
    container exec -i "$NODE" sh -c "cat > /usr/local/bin/${bin} && chmod +x /usr/local/bin/${bin}" < "${PKG_DIR}/${bin}"
  fi
done
if [ -f "${PKG_DIR}/calico.yaml" ] && ! container exec "$NODE" test -f /opt/packages/calico.yaml; then
  container exec -i "$NODE" sh -c 'cat > /opt/packages/calico.yaml' < "${PKG_DIR}/calico.yaml"
fi

# For q13 (aux-upgrade), stage v1.37.1 kubeadm/kubelet/kubectl and upgrade-images.txt.
if [ "$UPGRADE" = "1" ]; then
  for bin in kubeadm kubelet kubectl; do
    if [ -f "${PKG_DIR}/${bin}" ]; then
      container exec -i "$NODE" sh -c "cat > /opt/packages/${bin} && chmod +x /opt/packages/${bin}" < "${PKG_DIR}/${bin}"
    fi
  done
  if [ -f "${PKG_DIR}/upgrade-images.txt" ]; then
    container exec -i "$NODE" sh -c 'cat > /opt/packages/upgrade-images.txt' < "${PKG_DIR}/upgrade-images.txt"
  fi
fi
