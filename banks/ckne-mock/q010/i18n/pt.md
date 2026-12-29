<!-- options-digest: ffbd4b26d3d8 -->

## Question

Um pod com hostNetwork: true apresenta qual comportamento de rede?

## Options

- Fica sem conectividade externa
- Recebe um IP do pod CIDR normalmente
- Só se comunica com pods do mesmo namespace
- Usa a rede e o IP do nó

## Solution

**Usa a rede e o IP do nó** é a resposta correta: Com `hostNetwork: true`, o pod não recebe netns próprio: usa o IP e as interfaces do nó. Portas abertas competem com processos do host, e NetworkPolicies baseadas em podSelector geralmente não se aplicam como esperado.
