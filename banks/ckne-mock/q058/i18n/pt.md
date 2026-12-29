<!-- options-digest: e4582c57a92c -->

## Question

Qual comando mostra as entradas de rastreamento de conexão (NAT/estado) para investigar por onde uma conexão de pod está sendo traduzida?

## Options

- free -m
- lsof -i
- systemctl status conntrack
- conntrack -L

## Solution

**conntrack -L** é a resposta correta: `conntrack -L` lista a tabela de connection tracking do kernel (filtre com `grep <IP-do-pod>`): você vê a tupla original (pod→ClusterIP) e a traduzida (pod→endpoint) após o DNAT do kube-proxy — essencial para confirmar se o NAT de Service está acontecendo.
