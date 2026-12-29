<!-- options-digest: aad77fdf76c6 -->

## Question

Aplicações reportam timeouts de DNS de EXATOS 5 segundos, intermitentes, sob carga. Qual é a causa clássica?

## Options

- Cabo de rede ruim em um dos nós
- O CoreDNS é lento sob qualquer carga
- TTL zero nos registros retornados pelo upstream
- Race de conntrack entre consultas UDP paralelas

## Solution

**Race de conntrack entre consultas UDP paralelas** é a resposta correta: Os "5 segundos malditos": drops por corrida de inserção no conntrack com UDP. O NodeLocal DNSCache elimina o NAT do caminho (e faz upstream via TCP) — a correção estrutural mais recomendada.
