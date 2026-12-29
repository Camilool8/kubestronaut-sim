<!-- options-digest: 82c60d40123d -->

## Question

Un nœud fraîchement ajouté reste NotReady avec « container runtime network not ready: cni plugin not initialized ». Que vérifier ?

## Options

- Si etcd est compacté et sans alarmes d'espace
- Si le nœud a un GPU
- Si le CNI y tourne et y est configuré
- Si kube-scheduler tourne sur le nœud

## Solution

**Si le CNI y tourne et y est configuré** est la bonne réponse : Cette condition signifie que le kubelet n'a pas trouvé de CNI fonctionnel : en général le pod CNI (DaemonSet) n'a pas démarré (taints, image pull) ou n'a pas écrit la config. Sans CNI, seuls les pods hostNetwork tournent.
