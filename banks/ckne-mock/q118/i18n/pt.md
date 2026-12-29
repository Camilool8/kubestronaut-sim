<!-- options-digest: c2cb01abf1ee -->

## Question

Qual manifesto isola completamente todos os pods de um namespace (nenhum tráfego de entrada NEM de saída permitido)?

## Options

- Deletar todos os Services
- Apenas policyTypes: [Ingress] com podSelector: {}
- podSelector: {}, policyTypes: [Ingress, Egress], sem regras
- podSelector: {} com ingress: [{}] e egress: [{}] declarados

## Solution

**podSelector: {}, policyTypes: [Ingress, Egress], sem regras** é a resposta correta: Selecionar tudo e declarar ambos os policyTypes sem regras = default deny total. A variante com `[{}]` permite tudo (regra vazia casa qualquer origem/destino) — a pegadinha clássica do exame. A partir daí, cada acesso é liberado por policies adicionais.
