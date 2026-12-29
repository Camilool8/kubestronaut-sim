#!/usr/bin/env bash
set -euo pipefail

NS=ara
LEGACY=ara-legacy

# A clean start: Pods that a solved attempt left behind would stay Ready, since
# admission looks at a Pod only when it is created.
kubectl delete ns "$NS" "$LEGACY" --ignore-not-found --wait --timeout=120s >/dev/null

kubectl create ns "$NS"
kubectl create ns "$LEGACY"

kubectl apply -f - <<YAML
apiVersion: apps/v1
kind: Deployment
metadata:
  name: intake
  namespace: ${NS}
spec:
  replicas: 2
  selector:
    matchLabels: {app: intake}
  template:
    metadata:
      labels: {app: intake}
    spec:
      terminationGracePeriodSeconds: 1
      initContainers:
        - name: prepare
          image: busybox:1.37
          command: [sh, -c, "echo ready > /work/state"]
          volumeMounts:
            - {name: work, mountPath: /work}
      containers:
        - name: intake
          image: busybox:1.37
          command: [sh, -c, "cat /work/state && exec sleep infinity"]
          volumeMounts:
            - {name: work, mountPath: /work}
      volumes:
        - name: work
          emptyDir: {}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: scanner
  namespace: ${LEGACY}
spec:
  replicas: 1
  selector:
    matchLabels: {app: scanner}
  template:
    metadata:
      labels: {app: scanner}
    spec:
      # The host's process list is what the baseline level objects to.
      hostPID: true
      terminationGracePeriodSeconds: 1
      containers:
        - name: scanner
          image: busybox:1.37
          command: [sleep, infinity]
YAML

# In the order of the story: the Pods ran, the rule came, the Pods were removed.
kubectl -n "$NS" rollout status deploy/intake --timeout=120s >/dev/null
kubectl label ns "$NS" pod-security.kubernetes.io/enforce=restricted >/dev/null
kubectl -n "$NS" delete pod --all --wait >/dev/null

# The refusal is the clue, so the attempt starts once it is there to be read.
for _ in $(seq 30); do
  kubectl -n "$NS" get events --field-selector reason=FailedCreate -o name 2>/dev/null \
    | grep -q . && exit 0
  sleep 1
done
echo "q46 setup: the ReplicaSet of intake was not refused in Namespace ${NS}" >&2
exit 1
