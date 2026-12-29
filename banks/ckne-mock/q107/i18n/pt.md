<!-- options-digest: 5ba274bad91b -->

## Question

O que a ClusterNetworkPolicy adiciona em relação à NetworkPolicy tradicional?

## Options

- Firewall para a internet apenas
- Substitui o RBAC para tráfego de rede
- Escopo de cluster, prioridade e Deny/Pass
- Nada, é apenas renomeação da NetworkPolicy

## Solution

**Escopo de cluster, prioridade e Deny/Pass** é a resposta correta: O tier Admin dá aos administradores guardrails não-sobrescrevíveis (ex.: "nunca permitir egress para metadados da nuvem") e o tier Baseline define o default do cluster quando nenhuma NetworkPolicy seleciona o pod. Ordem: Admin → NetworkPolicy → Baseline. Suas regras usam as ações `Accept`, `Deny` e `Pass`. Ela substitui as antigas AdminNetworkPolicy e BaselineAdminNetworkPolicy.
