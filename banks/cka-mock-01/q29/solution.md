# Solution 29

## Look before you join

```bash
export KUBECONFIG=~/.kube/aux-join
kubectl get nodes
# NAME                     STATUS   ROLES           AGE   VERSION
# aux-join-control-plane   Ready    control-plane   4m    v1.37.0

kubectl -n vulpecula get pod
# relay-...   0/1   Pending
# relay-...   0/1   Pending
```

One node, and two Pods that no node can take yet.

## Get the join command from the control plane

A new machine shows a **bootstrap token** to be let in. Tokens expire, after 24
hours by default, so on a cluster that has been running for a while there is
nothing to reuse:

```bash
ssh cka-aux-join
kubeadm token list          # prints nothing
```

Make a new one. With `--print-join-command` you get the full line, ready to
copy:

```bash
kubeadm token create --print-join-command
# kubeadm join aux-join-control-plane:6443 --token <token> \
#   --discovery-token-ca-cert-hash sha256:<hash>
exit
```

The two values work in opposite directions. The **token** proves to the cluster
that the machine may join. The **hash** proves to the machine that it talks to
the right cluster, because it is the fingerprint of that cluster's certificate
authority.

## Join, and keep the kubelet on

```bash
ssh cka-aux-join-worker
kubeadm join aux-join-control-plane:6443 --token <token> \
  --discovery-token-ca-cert-hash sha256:<hash>
```

If it stops with `[ERROR SystemVerification]`, run the same line again with
`--ignore-preflight-errors=SystemVerification` at the end.

Among the warnings is one that matters:

```
[WARNING Service-kubelet]: kubelet service is not enabled,
please run 'systemctl enable kubelet.service'
```

`kubeadm` **started** the kubelet, so the node works now. It did not **enable**
it, so after a reboot nothing would start it again, and the node would stay
`NotReady`. Enabling is a separate step:

```bash
systemctl enable --now kubelet
systemctl is-enabled kubelet
# enabled
exit
```

## Label the node

```bash
export KUBECONFIG=~/.kube/aux-join
kubectl wait --for=condition=Ready node/aux-join-worker --timeout=120s
kubectl label node aux-join-worker site=edge
kubectl -n vulpecula rollout status deploy/relay
kubectl -n vulpecula get pod -o wide
# both Pods Running on aux-join-worker
```

The Pods were already created and only waited for a place. The scheduler looks
at them again when a node changes, so there is nothing to restart.

## When a join goes wrong

- **`/etc/kubernetes/kubelet.conf already exists`**, or port `10250` in use: the
  machine has joined something before. To start over, take the node out of the
  cluster first, with `kubectl delete node aux-join-worker`. Then run
  `kubeadm reset` on the machine, and join again.
- **The token is not accepted**: it has expired. Make another one.
- **The node stays `NotReady`**: look at the kubelet with `systemctl status
  kubelet` and `journalctl -u kubelet`, and check that the network plugin has a
  Pod on the node.
- `--control-plane` on the join command adds another **control plane** node
  instead of a worker. It also needs a certificate key. This task did not ask
  for it.
