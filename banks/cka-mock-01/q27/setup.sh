#!/usr/bin/env bash
set -euo pipefail

NS=carina

kubectl create ns "$NS" --dry-run=client -o yaml | kubectl apply -f -

# The answer is partly in the rollout history, which a Deployment builds from
# every template it has ever had. Applying over an earlier attempt would add to
# that history and change the revision numbers, so a reseed starts from nothing.
# The ConfigMap and the Secret are the candidate's to create.
kubectl -n "$NS" delete deploy ledger --ignore-not-found --cascade=foreground --wait >/dev/null
kubectl -n "$NS" delete configmap ledger-config --ignore-not-found >/dev/null
kubectl -n "$NS" delete secret ledger-db --ignore-not-found >/dev/null

# New on every seed. The checks compare with the hash, which stays on the Namespace
# when the candidate has moved the password out of the Deployment.
password=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n') || exit 1
hash=$(printf '%s' "$password" | sha256sum | cut -d' ' -f1) || exit 1
kubectl annotate ns "$NS" "sim/ledger-password-sha256=$hash" --overwrite >/dev/null

# maxUnavailable 0 is what keeps the old Pods serving while the broken release
# hangs.
release() { # change-cause, image, readiness port
  kubectl apply -f - <<YAML
apiVersion: apps/v1
kind: Deployment
metadata:
  name: ledger
  namespace: ${NS}
  annotations:
    kubernetes.io/change-cause: "$1"
spec:
  replicas: 3
  selector:
    matchLabels: {app: ledger}
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  template:
    metadata:
      labels: {app: ledger}
    spec:
      terminationGracePeriodSeconds: 5
      containers:
        - name: app
          image: $2
          ports:
            - name: http
              containerPort: 80
          env:
            - name: LEDGER_MODE
              value: double-entry
            - name: LEDGER_PASSWORD
              value: "$password"
          readinessProbe:
            httpGet:
              path: /
              port: $3
            periodSeconds: 3
YAML
}

release "1.0: first release of the ledger" nginx:1.27-alpine 80
kubectl -n "$NS" rollout status deploy/ledger --timeout=180s

release "1.1: move to nginx 1.29" nginx:1.29-alpine 80
kubectl -n "$NS" rollout status deploy/ledger --timeout=180s

# Nothing listens on 8081, so this one never becomes ready.
release "1.2: probe the new admin port" nginx:1.29-alpine 8081

# Not rollout status: this rollout is meant never to finish. Wait only until the
# one surge Pod of it exists, so the question opens in its final shape.
for _ in $(seq 1 30); do
  updated=$(kubectl -n "$NS" get deploy ledger -o jsonpath='{.status.updatedReplicas}' 2>/dev/null) || updated=''
  [ "$updated" = 1 ] && break
  sleep 2
done
