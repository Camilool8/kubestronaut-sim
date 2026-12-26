<!-- options-digest: e0af7cd19bc9 -->

## Question

Какой самый быстрый тест одновременно проверяет DNS и базовую связность нового кластера?

## Options

- ping 8.8.8.8 с вашей машины
- kubectl get nodes -o wide с проверкой INTERNAL-IP и версии
- kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local
- kubectl top pods --containers во всём kube-system

## Solution

**kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local** — правильный ответ: Этот one-liner создаёт pod, разрешает `kubernetes.default.svc.cluster.local`, проверяя resolv.conf, CoreDNS и Service kube-dns, а затем удаляет pod при выходе. Сбой сразу указывает на подсистему DNS/CNI.
