A Pod has been stuck in the `Pending` state for several minutes. Describing the Pod shows this event:

```bash
Warning  FailedScheduling  0/3 nodes are available: 3 node(s) had untolerated taint(s).
```

`kubectl describe nodes` shows that all three nodes have the taint `dedicated=gpu:NoSchedule`.

Which change lets this Pod be scheduled on these nodes?
