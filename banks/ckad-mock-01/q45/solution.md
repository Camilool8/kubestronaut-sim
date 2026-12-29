# Solution 45

Look at what runs now, and at the nodes:

```bash
k -n musca get deploy node-agent -o yaml
k -n musca get pods -o wide
k get nodes
k describe node sim-control-plane | grep -i taints
# Taints:  node-role.kubernetes.io/control-plane:NoSchedule
```

"One on every node" is the job of a DaemonSet. There is no
`kubectl create daemonset`. The quick way is to generate a Deployment and
edit it:

```bash
k -n musca create deploy node-agent --image=busybox:1.37 \
  --dry-run=client -o yaml > ds.yaml
```

Change `kind` to `DaemonSet`, delete `replicas`, `strategy` and `status`,
and fill in the rest until the file reads like this:

```bash
k apply -f - <<'EOF'
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-agent
  namespace: musca
spec:
  selector:
    matchLabels:
      app: node-agent
  template:
    metadata:
      labels:
        app: node-agent
        tier: telemetry
    spec:
      tolerations:
        - key: node-role.kubernetes.io/control-plane
          operator: Exists
          effect: NoSchedule
      containers:
        - name: agent
          image: busybox:1.37
          command: ["sh", "-c", "while true; do echo 'node-agent: collecting'; sleep 30; done"]
          env:
            - name: NODE_NAME
              valueFrom:
                fieldRef:
                  fieldPath: spec.nodeName
          volumeMounts:
            - name: varlog
              mountPath: /host/log
              readOnly: true
      volumes:
        - name: varlog
          hostPath:
            path: /var/log
EOF

k -n musca rollout status ds/node-agent --timeout=180s
k -n musca delete deploy node-agent
```

## Why a DaemonSet

A Deployment keeps a number of Pods and lets the scheduler place them.
Two replicas can share a node, and a third node gets nothing until
somebody raises the number. A DaemonSet keeps one Pod per node that can
take it, adds one when a node joins and removes it when the node leaves.

## The control plane

The control-plane node carries a `NoSchedule` taint, so ordinary Pods are
not placed there. A DaemonSet is no exception: without a toleration it
covers only the other node, and `DESIRED` shows one less than the number
of nodes. The toleration lets the Pod in. It does not force it there.

## NODE_NAME and the logs

The template is the same for every Pod, so a name typed into it is wrong
on all nodes but one. `fieldRef: spec.nodeName` is filled in per Pod.

`hostPath` mounts a directory of the node, so give it as little as it
needs. `readOnly: true` belongs on the volume mount.

## Verify

```bash
k -n musca get ds node-agent          # DESIRED and READY equal the node count
k -n musca get pods -o wide           # one per node
for p in $(k -n musca get pods -l app=node-agent -o name); do
  k -n musca exec "$p" -- sh -c 'echo "$NODE_NAME"; ls /host/log; grep " /host/log " /proc/mounts'
done
k -n musca get deploy                 # No resources found
```

The options on the mount line start with `ro`.
