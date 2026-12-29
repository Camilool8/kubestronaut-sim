#!/usr/bin/env bash
set -euo pipefail

# The answers are new on every seed: which of the four batch Deployments is busy,
# and which container of inventory holds memory. Names of Pods are generated, so
# a file left by an earlier attempt is wrong already.
BATCH=(circinus/import circinus/resize triangulum/export triangulum/reindex)
BOX=(api cache worker)
# The worker that no other task drains or stops. A Pod that moved would get a new
# name, and an answer that was right would be wrong.
NODE=sim-worker
busy=${BATCH[$(( RANDOM % ${#BATCH[@]} ))]}
big=${BOX[$(( RANDOM % ${#BOX[@]} ))]}

# What this question stands on, repaired if an earlier attempt broke it: the
# measuring itself, and the node its Pods run on.
kubectl apply -f /opt/sim/metrics-server.yaml >/dev/null
kubectl -n kube-system rollout status deploy/metrics-server --timeout=60s >/dev/null
kubectl patch node "$NODE" -p '{"spec": {"unschedulable": null, "taints": null}}' >/dev/null

kubectl delete ns circinus triangulum --ignore-not-found --wait --timeout=60s >/dev/null
kubectl create ns circinus
kubectl create ns triangulum

# What the checks compare with. The Pods read the same Secret, so nothing in
# their spec tells the busy one from the quiet ones.
for ns in circinus triangulum; do
  kubectl -n "$ns" create secret generic load \
    --from-literal=busy="${busy#*/}.${busy%/*}" --from-literal=big="$big" \
    --dry-run=client -o yaml | kubectl apply -f - >/dev/null
done

# A limit keeps a busy Pod small: 60m is six hundredths of one core. The one
# without the label gets more, so that it comes out on top when the label is left
# out of the search.
work() { # namespace name cpu-limit label [always]
  kubectl apply -f - <<YAML
apiVersion: apps/v1
kind: Deployment
metadata: {name: $2, namespace: $1}
spec:
  replicas: 1
  selector:
    matchLabels: {app: $2}
  template:
    metadata:
      labels: {app: $2${4:+, $4}}
    spec:
      nodeSelector: {kubernetes.io/hostname: $NODE}
      terminationGracePeriodSeconds: 1
      containers:
        - name: main
          image: busybox:1.37
          command:
            - sh
            - -c
            - |
              if [ "\$0" = always ] || [ "\$(cat /load/busy)" = "$2.$1" ]; then
                while :; do :; done
              fi
              exec sleep infinity
            - ${5:-seeded}
          resources:
            requests: {cpu: 5m, memory: 8Mi}
            limits: {cpu: $3, memory: 32Mi}
          volumeMounts:
            - {name: load, mountPath: /load}
      volumes:
        - name: load
          secret: {secretName: load}
YAML
}
for w in "${BATCH[@]}"; do work "${w%/*}" "${w#*/}" 60m "tier: batch"; done
work triangulum search 90m "tier: web" always

{
  cat <<YAML
apiVersion: v1
kind: Pod
metadata:
  name: inventory
  namespace: circinus
  labels: {app: inventory}
spec:
  nodeSelector: {kubernetes.io/hostname: $NODE}
  terminationGracePeriodSeconds: 1
  volumes:
    - name: load
      secret: {secretName: load}
  containers:
YAML
  for c in "${BOX[@]}"; do
    cat <<YAML
    - name: $c
      image: busybox:1.37
      command:
        - sh
        - -c
        - |
          [ "\$(cat /load/big)" != "\$0" ] || dd if=/dev/zero of=/dev/shm/data bs=1M count=40 2>/dev/null
          exec sleep infinity
        - $c
      resources:
        requests: {cpu: 5m, memory: 8Mi}
        limits: {cpu: 50m, memory: 64Mi}
      volumeMounts:
        - {name: load, mountPath: /load}
YAML
  done
} | kubectl apply -f -

for w in "${BATCH[@]}" triangulum/search; do
  kubectl -n "${w%/*}" rollout status "deploy/${w#*/}" --timeout=120s >/dev/null
done
kubectl -n circinus wait --for=condition=Ready pod/inventory --timeout=120s >/dev/null

# The first numbers after a start are low or missing. The attempt opens when the
# measured order is the seeded one.
measured() {
  [ "$(kubectl top pod -A -l tier=batch --sort-by=cpu --no-headers 2>/dev/null \
      | awk 'NR == 1 && $3+0 >= 30 {print $1 "/" $2}' | sed -E 's/-[a-z0-9]+-[a-z0-9]{5}$//')" = "$busy" ] &&
  [ "$(kubectl -n circinus top pod inventory --containers --no-headers 2>/dev/null \
      | sort -k4 -h | awk 'END {if ($4+0 >= 30) print $2}')" = "$big" ]
}
deadline=$(( $(date +%s) + 120 ))
until measured; do
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "q30 setup: metrics-server does not show the seeded load after 120s" >&2
    kubectl top pod -A -l tier=batch >&2 || true
    exit 1
  fi
  sleep 3
done
echo "q30 setup: the load is there and measured"
