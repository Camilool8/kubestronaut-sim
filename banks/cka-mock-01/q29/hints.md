## Hint 1

A machine needs two things to join: the address of the API server, and a proof
that it is allowed in. The proof is a **bootstrap token**. It lives for a day at
most by default, and this cluster has none left.

Make the token on the control plane, where `kubeadm` has the credentials for
it. Use it on the new machine. Read what `kubeadm` prints there, warnings
included: one of them is about the second point of the task.

A node that has only just joined carries no labels of yours, so `relay` stays
`Pending` until you add one.

## Hint 2

One command on the control plane makes a token and prints the whole line to run
on the new machine:

```bash
kubeadm token create --print-join-command
```

`kubeadm join` starts the kubelet, but it does not make it start at boot. That
is a setting of `systemd`:

```bash
systemctl is-enabled kubelet
```

The label goes on the Node object, through the API of `aux-join`. The new
machine has no admin kubeconfig, so do it from the control plane, or from this
instance with `--kubeconfig ~/.kube/aux-join`.
