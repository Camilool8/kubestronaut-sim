<!-- options-digest: d0434f464100 -->

## Question

Conexões falham intermitentemente sob carga e o dmesg do nó mostra "nf_conntrack: table full, dropping packet". Qual métrica confirma e qual a correção?

## Options

- Reiniciar o CNI resolve definitivamente
- Observar node_nf_conntrack_entries; subir o max
- Observar apiserver_request_total; escalar o apiserver
- Verificar coredns_cache_hits_total; limpar o cache do CoreDNS

## Solution

**Observar node_nf_conntrack_entries; subir o max** é a resposta correta: Cada conexão NAT-eada ocupa uma entrada conntrack. Tabela cheia = drops silenciosos e falhas intermitentes. Monitore a razão entries/limit no node_exporter e ajuste `nf_conntrack_max`.
