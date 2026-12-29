<!-- options-digest: 345e409cfe0d -->

## Question

Какой самый быстрый тест одновременно проверяет DNS и базовую связность нового кластера?

## Options

- ping 8.8.8.8 с вашей машины
- kubectl get nodes -o wide с проверкой INTERNAL-IP и версии
- nslookup Service kubernetes из pod
- kubectl top pods --containers во всём kube-system

## Solution

**nslookup Service kubernetes из pod** — правильный ответ: One-liner `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` создаёт pod, разрешает `kubernetes.default.svc.cluster.local`, проверяя resolv.conf, CoreDNS и Service kube-dns, а затем удаляет pod при выходе. Сбой сразу указывает на подсистему DNS/CNI.
