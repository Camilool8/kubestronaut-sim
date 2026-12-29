#!/usr/bin/env bash
set -euo pipefail

NS=eridanus

kubectl create ns "$NS" --dry-run=client -o yaml | kubectl apply -f -

# Both answers are new on every seed, so a file left on an instance by an
# earlier attempt scores nothing after a reseed. The Pod has to go with them:
# its logs are the question.
kubectl -n "$NS" delete deploy settlement --ignore-not-found --cascade=foreground --wait >/dev/null

seed=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n') || exit 1
batch=$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n') || exit 1

# The checks work the code out again from this seed. The Secret does not hold the
# code itself, so the log stays the short way to it.
kubectl -n "$NS" create secret generic gateway-boot --from-literal=seed="$seed" \
  --dry-run=client -o yaml | kubectl apply -f -

# gateway fails exactly once per Pod. The init container hands it the code in a
# file that the first run prints and removes, so the second run finds none and
# stays up. The volume is in memory: a new Pod, or a node that restarted, gets an
# empty one, runs the init container again and ends in the same state, with the
# code in the previous instance's log. A volume on disk would keep the file
# removed, and the restart of the node would push that log out.
kubectl apply -f - <<YAML
apiVersion: apps/v1
kind: Deployment
metadata:
  name: settlement
  namespace: ${NS}
spec:
  replicas: 1
  selector:
    matchLabels: {app: settlement}
  template:
    metadata:
      labels: {app: settlement}
    spec:
      terminationGracePeriodSeconds: 2
      volumes:
        - name: boot
          secret:
            secretName: gateway-boot
        - name: state
          emptyDir: {medium: Memory}
      initContainers:
        - name: prepare
          image: busybox:1.37
          command: ["sh", "-c"]
          args:
            - echo "GW-\$(sha256sum < /boot/seed | cut -c1-8 | tr a-f A-F)" > /state/pending
          volumeMounts:
            - {name: boot, mountPath: /boot, readOnly: true}
            - {name: state, mountPath: /state}
      containers:
        - name: gateway
          image: busybox:1.37
          command: ["sh", "-c"]
          args:
            - |
              trap 'exit 0' TERM
              echo "gateway: starting"
              echo "gateway: loading settlement routes"
              if [ -f /state/pending ]; then
                echo "gateway: FATAL route table rejected, error code \$(cat /state/pending)"
                rm /state/pending
                exit 1
              fi
              echo "gateway: routes loaded, listening"
              while true; do sleep 30 & wait \$!; echo "gateway: health check ok"; done
          volumeMounts:
            - {name: state, mountPath: /state}
        - name: audit
          image: busybox:1.37
          env:
            - {name: BATCH, value: "${batch}"}
          command: ["sh", "-c"]
          args:
            - |
              trap 'exit 0' TERM
              entry() { echo "audit: req=\$BATCH-\$1 user=\$2 action=\$3 \$4"; }
              entry 01 ana   read     ALLOWED
              entry 02 luis  transfer "DENIED reason=over-limit"
              entry 03 maria read     ALLOWED
              entry 04 luis  transfer "ALLOWED note=retry-after-denied"
              entry 05 pedro export   "DENIED reason=missing-role"
              entry 06 ana   transfer ALLOWED
              entry 07 sofia close    "DENIED reason=expired-token"
              entry 08 maria read     ALLOWED
              while true; do sleep 30 & wait \$!; echo "audit: queue empty"; done
        - name: metrics
          image: busybox:1.37
          command: ["sh", "-c"]
          args:
            - |
              trap 'exit 0' TERM
              while true; do echo "metrics: scrape ok, denied_total=3"; sleep 30 & wait \$!; done
YAML

# rollout status is satisfied by the moment before gateway first exits, so wait
# for the state the question describes.
state=''
for _ in $(seq 1 90); do
  state=$(kubectl -n "$NS" get pod -l app=settlement -o json 2>/dev/null \
    | jq -r '.items[] | select(.metadata.deletionTimestamp == null)
        | .status.containerStatuses[]? | select(.name == "gateway")
        | "\(.restartCount) \(.ready)"' 2>/dev/null) || state=''
  [ "$state" = "1 true" ] && break
  sleep 2
done
[ "$state" = "1 true" ] || { echo "q28 setup: gateway is at '$state', want one restart and ready" >&2; exit 1; }
