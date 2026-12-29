#!/usr/bin/env bash
set -euo pipefail

kubectl -n indus delete pvc ledger-data --timeout=60s
kubectl apply -f - <<YAML
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ledger-data
  namespace: indus
spec:
  storageClassName: indus-disk
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 2Gi
YAML
kubectl -n indus wait --for=jsonpath='{.status.phase}'=Bound pvc/ledger-data --timeout=60s
kubectl patch pv "$(kubectl -n indus get pvc ledger-data -o jsonpath='{.spec.volumeName}')" \
  -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}'
kubectl -n indus rollout status deploy/ledger --timeout=90s
