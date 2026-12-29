# Solution 46

## Find who said no

```bash
kubectl -n ara get deploy,rs,pod
# deployment.apps/intake         0/2     0            0
# replicaset.apps/intake-...     2         0         0
```

There is a ReplicaSet and no Pod. The ReplicaSet is what creates Pods, so it is
the one that was refused:

```bash
kubectl -n ara describe rs
# Warning  FailedCreate  replicaset-controller  Error creating: pods "intake-..."
#   is forbidden: violates PodSecurity "restricted:latest":
#   allowPrivilegeEscalation != false (containers "prepare", "intake" must set ...),
#   unrestricted capabilities (containers "prepare", "intake" must set ...),
#   runAsNonRoot != true (pod or containers "prepare", "intake" must set ...),
#   seccompProfile (pod or containers "prepare", "intake" must set ...)
```

This is **admission control**. The request was valid and the user was allowed to
make it, and then one more step looked at the content of the Pod and refused it.
The rule comes from a label of the Namespace:

```bash
kubectl get ns ara --show-labels
# pod-security.kubernetes.io/enforce=restricted
```

`enforce` looks at a Pod only when the Pod is created. The old Pods kept running
after the rule came, and nothing looked wrong until they had to be replaced. A
Deployment is not a Pod, so it is never refused: only its ReplicaSet complains.

## Give the Pods what the level asks for

```bash
kubectl -n ara edit deploy intake
```

The API server checks the Pod template when you save. As long as something is
missing, `kubectl` prints `Warning: would violate PodSecurity ...` with the rest
of the list. No warning means the Pods will be let in.

```yaml
    spec:
      securityContext:                    # holds for every container of the Pod
        runAsUser: 10001
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      initContainers:
        - name: prepare
          securityContext:                # these two exist per container only
            allowPrivilegeEscalation: false
            capabilities:
              drop: ["ALL"]
      containers:
        - name: intake
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: ["ALL"]
```

```bash
kubectl -n ara rollout status deploy/intake
kubectl -n ara get pod
```

Two mistakes are easy to make here. The first is the **init container**: it
counts too, and one container without the settings is enough to refuse the whole
Pod. The second is `runAsNonRoot: true` without `runAsUser`: the Pod is let in,
and then stays in `CreateContainerConfigError`, because the image starts as root.

## Warn without refusing

```bash
kubectl label ns ara-legacy pod-security.kubernetes.io/warn=baseline
# namespace/ara-legacy labeled
```

The label says nothing yet. It speaks when somebody sends a Pod, or an object
that makes Pods. Try it with a Pod that is sent and not stored:

```bash
kubectl -n ara-legacy run test --image=busybox:1.37 --dry-run=server \
  --overrides='{"spec": {"hostPID": true}}'
# Warning: would violate PodSecurity "baseline:latest": host namespaces (hostPID=true)
# pod/test created (server dry run)
```

There is one label per mode, and each one takes a level (`privileged`, `baseline`
or `restricted`):

| Label | A Pod that breaks the level |
|---|---|
| `pod-security.kubernetes.io/enforce` | is refused |
| `pod-security.kubernetes.io/audit` | is let in, and noted in the audit log |
| `pod-security.kubernetes.io/warn` | is let in, and the person who sent it sees a warning |

To see what a level would do to a Namespace before you turn it on, ask the API
server without changing anything:

```bash
kubectl label --dry-run=server --overwrite ns ara-legacy \
  pod-security.kubernetes.io/enforce=baseline
# Warning: existing pods in namespace "ara-legacy" violate the new PodSecurity
#   enforce level "baseline:latest"
# Warning: scanner-...: host namespaces
```
