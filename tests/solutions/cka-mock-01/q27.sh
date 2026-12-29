#!/usr/bin/env bash
set -euo pipefail

kubectl -n carina rollout undo deploy/ledger --to-revision=2
kubectl -n carina rollout status deploy/ledger --timeout=180s

kubectl -n carina create configmap ledger-config \
  --from-literal=LEDGER_MODE=double-entry \
  --from-literal=LEDGER_CURRENCY=DOP \
  --dry-run=client -o yaml | kubectl apply -f -
password=$(kubectl -n carina get deploy ledger -o json \
  | jq -r '.spec.template.spec.containers[0].env[]
           | select(.name == "LEDGER_PASSWORD") | .value // empty')
# Run again after it has worked once, the Deployment no longer has the password.
[ -n "$password" ] || password=$(kubectl -n carina get secret ledger-db -o json \
  | jq -r '.data.password | @base64d')
kubectl -n carina create secret generic ledger-db \
  --from-literal=password="$password" \
  --dry-run=client -o yaml | kubectl apply -f -

kubectl -n carina patch deploy ledger --type=strategic -p '
spec:
  template:
    spec:
      containers:
        - name: app
          env:
            - name: LEDGER_MODE
              value: null
              valueFrom:
                configMapKeyRef:
                  name: ledger-config
                  key: LEDGER_MODE
            - name: LEDGER_PASSWORD
              $patch: delete
          volumeMounts:
            - name: db
              mountPath: /etc/ledger/db
              readOnly: true
      volumes:
        - name: db
          secret:
            secretName: ledger-db
'

kubectl -n carina rollout status deploy/ledger --timeout=180s
