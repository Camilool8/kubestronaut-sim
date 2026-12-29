## Hint 1

`kubectl get pod` is empty, so there is no Pod to describe and no log to read.
Something above the Pods was told no. A Deployment does not create Pods itself:
follow the chain down to the object that does, and read its events.

The answer names a Pod Security level, and lists every setting that is missing.
Look at the labels of the Namespace to see where that level comes from.

## Hint 2

```bash
kubectl -n ara describe rs
kubectl get ns ara --show-labels
```

The rules count for **every** container, the init container too. Some of the
settings may go in the `securityContext` of the Pod, where they hold for all of
its containers. `allowPrivilegeEscalation` and `capabilities` may not, so each
container needs its own.

When you save the Deployment, `kubectl` prints a warning that names what is still
missing.

`runAsNonRoot: true` alone is not enough. This image runs as root, so the kubelet
would refuse to start it. Give a user ID as well.

For the second Namespace, the same label has three modes: `enforce`, `audit` and
`warn`.
