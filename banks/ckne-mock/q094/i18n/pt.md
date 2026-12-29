<!-- options-digest: 90d8f40f6e46 -->

## Question

No Cilium Cluster Mesh, como tornar um Service disponível e balanceado entre todos os clusters conectados?

## Options

- A annotation service.cilium.io/global
- Expor via NodePort em todos os nós
- Copiar o ClusterIP manualmente
- Somente via Ingress compartilhado entre os clusters

## Solution

**A annotation service.cilium.io/global** é a resposta correta: Com o mesmo nome e namespace em todos os clusters e a annotation global, o Cilium funde os backends de todos os clusters no balanceamento. Extras: `service.cilium.io/affinity: local` prefere endpoints do cluster local, com failover automático para remotos se os locais caírem.
