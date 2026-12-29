<!-- options-digest: 82c60d40123d -->

## Question

Um nó recém-adicionado permanece NotReady com a condição "container runtime network not ready: cni plugin not initialized". O que verificar?

## Options

- Se o etcd está compactado e sem alarmes de espaço
- Se o node tem GPU
- Se o CNI está rodando e configurado nele
- Se o kube-scheduler está no nó

## Solution

**Se o CNI está rodando e configurado nele** é a resposta correta: Essa condição indica que o kubelet não encontrou um CNI funcional: normalmente o pod do CNI (DaemonSet) não subiu no nó (taints, image pull) ou não escreveu a config. Sem CNI, apenas pods hostNetwork conseguem rodar.
