#!/usr/bin/env bash
set -euo pipefail

# Strategic merge: containers are matched by name, so images and commands stay.
kubectl -n ara patch deploy intake --type strategic -p '
spec:
  template:
    spec:
      securityContext:
        runAsUser: 10001
        runAsNonRoot: true
        seccompProfile: {type: RuntimeDefault}
      initContainers:
        - name: prepare
          securityContext: &container
            allowPrivilegeEscalation: false
            capabilities: {drop: ["ALL"]}
      containers:
        - name: intake
          securityContext: *container
'
kubectl -n ara rollout status deploy/intake --timeout=120s

kubectl label ns ara-legacy pod-security.kubernetes.io/warn=baseline --overwrite
