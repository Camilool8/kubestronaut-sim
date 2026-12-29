#!/usr/bin/env bash
set -euo pipefail
kubectl create ns musca --dry-run=client -o yaml | kubectl apply -f -

# Back to the starting state: an earlier attempt may have left a DaemonSet, or
# a Deployment edited in ways apply cannot undo.
kubectl -n musca delete daemonset node-agent \
  --ignore-not-found --cascade=foreground --wait=true --timeout=90s >/dev/null
kubectl -n musca delete deployment node-agent \
  --ignore-not-found --cascade=foreground --wait=true --timeout=90s >/dev/null

kubectl -n musca apply -f - <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: node-agent
  namespace: musca
spec:
  replicas: 2
  selector:
    matchLabels:
      app: node-agent
  template:
    metadata:
      labels:
        app: node-agent
        tier: telemetry
    spec:
      terminationGracePeriodSeconds: 2
      containers:
        - name: agent
          image: busybox:1.37
          command: ["sh", "-c", "while true; do echo 'node-agent: collecting'; sleep 30; done"]
EOF

kubectl -n musca rollout status deployment/node-agent --timeout=180s
