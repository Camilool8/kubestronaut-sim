This task is on a **separate cluster** called `aux-join`. Nothing you do here
touches the cluster your other tasks use.

`aux-join` has one node, its control plane. A second machine stands ready
beside it, and is not part of the cluster yet. You are root on both:

```bash
ssh cka-aux-join           # aux-join-control-plane, the control plane
ssh cka-aux-join-worker    # aux-join-worker, the new machine
```

`containerd`, `kubelet` and `kubeadm` are installed on the new machine, in the
version the cluster runs. The images it needs are already there.

1. Use `kubeadm` to add the new machine to `aux-join` as a **worker** node. Keep
   its own name, `aux-join-worker`. It has to reach `Ready`.
2. After a reboot, the machine has to come back as a node by itself, with nobody
   logging in to start anything.
3. Deployment `relay` in Namespace `vulpecula` waits for a node with the label
   `site=edge`. Give the new node that label. Both Pods of `relay` have to run
   there. Leave the Deployment as it is.

From this instance, the cluster answers to its own kubeconfig:

```bash
k --kubeconfig ~/.kube/aux-join get nodes
```

These machines are containers, so `kubeadm` prints some warnings about swap and
cgroups that you can leave alone. On some computers it also stops with
`[ERROR SystemVerification]`, because it cannot read the settings of the kernel
from inside a container. That error is not part of the question. Add
`--ignore-preflight-errors=SystemVerification` to the command and go on.
