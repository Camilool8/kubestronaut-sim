**Add a toleration for `dedicated=gpu` to the Pod** is correct: every node has the taint `dedicated=gpu:NoSchedule`, and such a taint keeps away each new Pod that does not tolerate it. The event says that all three nodes have a taint this Pod does not tolerate, and the description of the nodes names it. With a matching toleration in `spec.tolerations`, the nodes become possible choices again.

Why the others are wrong:

- **Add the label `dedicated=gpu` to the Pod** — a label describes the Pod for selectors, such as the one of a Service. The scheduler does not compare Pod labels with the taints of a node.
- **Lower the CPU and memory requests of the Pod** — requests that are too large give an event such as `Insufficient memory`. This event names a taint, so the size of the Pod is not what stops it.
- **Set `nodeSelector` to `dedicated: gpu` in the Pod** — a node selector limits the Pod to nodes with that label. It does not tolerate a taint, so the same nodes still refuse the Pod.
