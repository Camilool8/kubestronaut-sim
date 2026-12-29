#!/usr/bin/env bash
set -euo pipefail

# q29 owns the aux-join cluster and nothing else. kind builds it with a control
# plane and a worker, and the worker is then taken out again: what is left is a
# machine with containerd, kubelet, kubeadm and every image it needs, in the
# version of the cluster, that belongs to no cluster.
#
# shellcheck source=../../_lib/aux-cluster.sh
. /banks/_lib/aux-cluster.sh

CLUSTER=aux-join
CP=aux-join-control-plane
WORKER=aux-join-worker
WORKER_SSH=2216
NS=vulpecula
IMAGE=busybox:1.37
CFG=/tmp/q29-aux-join-config.yaml
KCFG=/tmp/q29-aux-join.kubeconfig

kaux() { kubectl --kubeconfig "$KCFG" --request-timeout=20s "$@"; }

cat > "$CFG" <<YAML
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
  - role: worker
    extraPortMappings:
      - {containerPort: 22, hostPort: ${WORKER_SSH}, protocol: TCP}
YAML

up() {
  aux_up join --config "$CFG"
  kind get kubeconfig --name "$CLUSTER" > "$KCFG"
}

# The starting state: one node in the API, and a machine that has not joined
# anything and does not start its kubelet.
at_start() {
  [ "$(kaux get nodes -o name 2>/dev/null)" = "node/${CP}" ] || return 1
  docker exec "$WORKER" sh -c '
    test ! -e /etc/kubernetes/kubelet.conf &&
    test ! -e /etc/kubernetes/pki/ca.crt &&
    test ! -e /kind/kubeadm.conf &&
    ! systemctl is-enabled --quiet kubelet &&
    ! systemctl is-active --quiet kubelet' >/dev/null 2>&1
}

take_worker_out() {
  kaux delete node "$WORKER" --ignore-not-found >/dev/null
  # /kind/kubeadm.conf holds the token kind joined this machine with, and
  # kubeadm reset leaves the CNI configuration behind.
  docker exec "$WORKER" sh -c '
    kubeadm reset -f >/dev/null 2>&1
    systemctl disable --now kubelet >/dev/null 2>&1
    rm -rf /etc/cni/net.d/* /kind/kubeadm.conf'
  kaux delete pod -A --field-selector "spec.nodeName=${WORKER}" \
    --force --grace-period=0 >/dev/null 2>&1 || true
}

existed=''
if kind get clusters 2>/dev/null | grep -qx "$CLUSTER"; then existed=1; fi
up

if ! at_start; then
  # A joined worker, a second node under another name, a control plane somebody
  # reset: building again costs about 20 seconds and undoes all of them.
  if [ -n "$existed" ]; then
    echo "q29 setup: ${CLUSTER} is not at its starting state — building it again"
    kind delete cluster --name "$CLUSTER" --kubeconfig "$KCFG" >/dev/null
    up
  fi
  take_worker_out
fi

at_start || {
  echo "q29 setup: ${WORKER} is still part of ${CLUSTER}, or its kubelet still starts by itself." >&2
  kaux get nodes >&2 || true
  exit 1
}

# kind's own token is good for a day and is the same on every cluster it makes.
kaux -n kube-system delete secret --field-selector type=bootstrap.kubernetes.io/token \
  --ignore-not-found >/dev/null

# relay runs on the new machine, so that is where its image has to be.
if ! docker exec "$WORKER" ctr -n k8s.io images ls -q | grep -qx "docker.io/library/${IMAGE}"; then
  _aux_load_image "$CLUSTER" "$IMAGE"
fi

kaux create ns "$NS" --dry-run=client -o yaml | kaux apply -f - >/dev/null
kaux apply -f - <<YAML
apiVersion: apps/v1
kind: Deployment
metadata:
  name: relay
  namespace: ${NS}
spec:
  replicas: 2
  selector:
    matchLabels: {app: relay}
  template:
    metadata:
      labels: {app: relay}
    spec:
      nodeSelector: {site: edge}
      terminationGracePeriodSeconds: 1
      containers:
        - name: relay
          image: ${IMAGE}
          command: [sleep, infinity]
          resources:
            requests: {cpu: 10m, memory: 16Mi}
YAML

# aux_up waits for the login of the control plane only.
deadline=$(( $(date +%s) + 30 ))
until ssh -n -i /shared/ssh/id_ed25519 -p "$WORKER_SSH" \
    -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
    -o ConnectTimeout=3 -o LogLevel=ERROR root@127.0.0.1 true 2>/dev/null; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "q29 setup: no login to ${WORKER} on port ${WORKER_SSH} within 30s" >&2
    exit 1
  fi
  sleep 1
done

echo "q29 setup: ${CLUSTER} has one node, and ${WORKER} is ready to join it"
