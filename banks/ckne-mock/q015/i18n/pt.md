<!-- options-digest: d0d78cabbd42 -->

## Question

O que o DNS retorna ao consultar um headless Service (clusterIP: None) com selector?

## Options

- Um registro CNAME para o kube-apiserver
- O ClusterIP do Service
- NXDOMAIN sempre
- Registros A/AAAA dos pods prontos

## Solution

**Registros A/AAAA dos pods prontos** é a resposta correta: Headless Services não têm VIP: o CoreDNS responde com os IPs dos pods prontos que casam com o selector. Em StatefulSets, cada pod ganha também um registro estável `pod.service.ns.svc.cluster.local` — essencial para bancos e descoberta por identidade.
