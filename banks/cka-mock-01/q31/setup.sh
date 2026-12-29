#!/usr/bin/env bash
set -euo pipefail

NS=indus
SC=indus-disk
# The worker that no other task drains, taints or stops.
NODE=sim-worker

# An earlier answer goes first: the claim, whatever uses it, the class, and every
# volume of the class, also one the candidate added. A claim that found that one
# would be solved before anybody touched it. All of it belongs to this question.
kubectl delete ns "$NS" --ignore-not-found --wait --timeout=90s >/dev/null
for pv in $(kubectl get pv -o json | jq -r --arg sc "$SC" '.items[] | select(.spec.storageClassName == $sc) | .metadata.name'); do
  kubectl delete pv "$pv" --ignore-not-found --wait --timeout=60s >/dev/null
done
kubectl delete storageclass "$SC" --ignore-not-found >/dev/null
kubectl patch node "$NODE" -p '{"spec": {"unschedulable": null, "taints": null}}' >/dev/null
kubectl create ns "$NS"

# No provisioner, so no volume is ever made for a claim that fits none. Immediate,
# so that a claim that fits binds at once, before the Pod is looked at.
kubectl apply -f - <<YAML
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: $SC
provisioner: kubernetes.io/no-provisioner
volumeBindingMode: Immediate
YAML

volume() {
  kubectl apply -f - <<YAML
apiVersion: v1
kind: PersistentVolume
metadata:
  name: $SC-$1
spec:
  capacity: {storage: $2}
  accessModes: [ReadWriteOnce]
  persistentVolumeReclaimPolicy: Delete
  storageClassName: $SC
  hostPath: {path: /mnt/$SC-$1, type: DirectoryOrCreate}
  nodeAffinity:
    required:
      nodeSelectorTerms:
        - matchExpressions:
            - {key: kubernetes.io/hostname, operator: In, values: [$NODE]}
YAML
}
volume a 1Gi
volume b 5Gi

# Two reasons not to bind: more than any volume has, and a mode none offers.
kubectl apply -f - <<YAML
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ledger-data
  namespace: $NS
spec:
  storageClassName: $SC
  accessModes: [ReadWriteMany]
  resources:
    requests: {storage: 10Gi}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ledger
  namespace: $NS
  labels: {app: ledger}
spec:
  replicas: 1
  strategy: {type: Recreate}
  selector:
    matchLabels: {app: ledger}
  template:
    metadata:
      labels: {app: ledger}
    spec:
      terminationGracePeriodSeconds: 1
      containers:
        - name: ledger
          image: busybox:1.37
          command: [sh, -c, "while :; do date >> /var/lib/ledger/entries; sleep 5; done"]
          readinessProbe:
            exec: {command: [test, -s, /var/lib/ledger/entries]}
            periodSeconds: 2
          resources:
            requests: {cpu: 10m, memory: 16Mi}
          volumeMounts:
            - {name: data, mountPath: /var/lib/ledger}
      volumes:
        - name: data
          persistentVolumeClaim: {claimName: ledger-data}
YAML

for _ in $(seq 30); do
  [ "$(kubectl -n "$NS" get pvc ledger-data -o jsonpath='{.status.phase}')" = Pending ] && break
  sleep 1
done
echo "q31 setup: ledger waits for a claim that fits no volume"
