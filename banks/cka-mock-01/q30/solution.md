# Solution 30

## The Pod that uses the most CPU

```bash
kubectl top pod -A -l tier=batch --sort-by=cpu
# NAMESPACE    NAME         CPU(cores)   MEMORY(bytes)
# triangulum   export-...   60m          0Mi
# circinus     import-...   1m           0Mi
```

`-A` looks in every Namespace, `-l` keeps only the Pods of the batch team, and
`--sort-by=cpu` puts the highest first. The name is different on every attempt:

```bash
kubectl top pod -A -l tier=batch --sort-by=cpu --no-headers \
  | head -1 | awk '{print $2}' > /opt/course/30/cpu-pod.txt
```

Without the label, another Pod is on top. It is busier, and it is not the batch
team's.

## The container that uses the most memory

A Pod is measured as the sum of its containers. `--containers` splits it up:

```bash
kubectl -n circinus top pod inventory --containers
# POD         NAME      CPU(cores)   MEMORY(bytes)
# inventory   ...       0m           0Mi
# inventory   ...       0m           40Mi
# inventory   ...       0m           0Mi

echo <name> > /opt/course/30/memory-container.txt
```

## Where the numbers come from

`kubectl top` asks the **Metrics API**, which **metrics-server** answers. It
collects from the kubelet of every node, about every 15 seconds, and keeps only
the last values. So there is no history, and a new Pod has no numbers for a
moment:

```bash
kubectl get apiservice v1beta1.metrics.k8s.io
kubectl -n kube-system get deploy metrics-server
```

`error: Metrics API not available` means that this part is missing or not
healthy. The Pods themselves may be fine.

| Command | Shows |
|---|---|
| `kubectl top node` | what each node uses |
| `kubectl top pod -A --sort-by=memory` | the Pods that use the most memory |
| `kubectl describe node` | what Pods **requested**, which is what the scheduler counts with |
