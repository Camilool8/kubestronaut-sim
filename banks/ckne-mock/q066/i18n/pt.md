<!-- options-digest: 345e409cfe0d -->

## Question

Qual é o teste mais rápido para validar, de uma vez, DNS e conectividade básica de um novo cluster?

## Options

- ping 8.8.8.8 a partir da sua máquina
- kubectl get nodes -o wide conferindo INTERNAL-IP e versão
- nslookup do Service kubernetes a partir de um pod
- kubectl top pods --containers em kube-system inteiro

## Solution

**nslookup do Service kubernetes a partir de um pod** é a resposta correta: O one-liner `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` cria um pod, resolve `kubernetes.default.svc.cluster.local` (exercitando resolv.conf, CoreDNS e o Service kube-dns) e remove o pod ao sair. Falhas aqui apontam imediatamente para o subsistema DNS/CNI.
