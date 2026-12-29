<!-- options-digest: 345e409cfe0d -->

## Question

Quel est le test le plus rapide pour valider d'un coup le DNS et la connectivité de base d'un nouveau cluster ?

## Options

- ping 8.8.8.8 depuis votre machine
- kubectl get nodes -o wide avec INTERNAL-IP et version
- nslookup du Service kubernetes depuis un pod
- kubectl top pods --containers sur tout kube-system

## Solution

**nslookup du Service kubernetes depuis un pod** est la bonne réponse : Le one-liner `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` crée un pod, résout `kubernetes.default.svc.cluster.local` (exerçant resolv.conf, CoreDNS et le Service kube-dns) et se supprime en sortant. Un échec ici pointe directement le sous-système DNS/CNI.
