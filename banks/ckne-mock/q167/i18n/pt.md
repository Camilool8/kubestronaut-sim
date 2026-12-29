<!-- options-digest: 67baf2266c8c -->

## Question

Seu Grafana de rede por pod tem milhões de séries e o Prometheus consome dezenas de GB. A maior fonte do problema costuma ser:

## Options

- O tema escuro do Grafana
- Gráficos com cores demais
- Excesso de dashboards abertos ao mesmo tempo
- Cardinalidade explosiva de labels

## Solution

**Cardinalidade explosiva de labels** é a resposta correta: Séries por entidade efêmera (pod hash, veth, IP) acumulam para sempre. Regra de ouro de observabilidade de rede: rotule pelo ESTÁVEL (namespace/workload), não pelo efêmero.
