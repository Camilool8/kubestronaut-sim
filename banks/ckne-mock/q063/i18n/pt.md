<!-- options-digest: 20f03c798731 -->

## Question

Qual combinação fornece a um pod uma interface secundária de altíssimo desempenho, com acesso quase direto à NIC física (NFV/baixa latência)?

## Options

- Duas réplicas do kube-proxy
- Aumentar requests de CPU
- hostPort + NodePort combinados na mesma porta física
- Multus com o SR-IOV CNI e device plugin

## Solution

**Multus com o SR-IOV CNI e device plugin** é a resposta correta: SR-IOV divide a NIC física em Virtual Functions (VFs) entregues diretamente ao pod (bypass da pilha do host), com o device plugin gerenciando a alocação e o Multus anexando a interface — padrão em telco/NFV e workloads de baixa latência.
