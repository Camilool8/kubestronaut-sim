<!-- options-digest: e0af7cd19bc9 -->

## Question

Qual é o teste mais rápido para validar, de uma vez, DNS e conectividade básica de um novo cluster?

## Options

- ping 8.8.8.8 a partir da sua máquina
- kubectl get nodes -o wide conferindo INTERNAL-IP e versão
- kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local
- kubectl top pods --containers em kube-system inteiro

## Solution

**kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local** é a resposta correta: Esse one-liner cria um pod, resolve `kubernetes.default.svc.cluster.local` (exercitando resolv.conf, CoreDNS e o Service kube-dns) e remove o pod ao sair. Falhas aqui apontam imediatamente para o subsistema DNS/CNI.
