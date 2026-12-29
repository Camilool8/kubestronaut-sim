#!/usr/bin/env bash
set -euo pipefail

# q29 reference solution: a token made on the control plane, the join on the new
# machine, the kubelet enabled there, and the label through the API.

KC=/home/candidate/.kube/aux-join
NODE=aux-join-worker

SSH_OPTS=(-n -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null
          -o LogLevel=ERROR -o ConnectTimeout=10)
kaux() { kubectl --kubeconfig "$KC" "$@"; }

join=$(ssh "${SSH_OPTS[@]}" cka-aux-join kubeadm token create --print-join-command)

# SystemVerification reads the configuration of the host's kernel, which most
# Linux distributions do not show to a container.
# shellcheck disable=SC2029  # the join command is meant to expand here
ssh "${SSH_OPTS[@]}" cka-aux-join-worker \
  "$join --ignore-preflight-errors=SystemVerification && systemctl enable --now kubelet"

kaux wait --for=condition=Ready "node/$NODE" --timeout=180s
kaux label node "$NODE" site=edge --overwrite
kaux -n vulpecula rollout status deploy/relay --timeout=120s
