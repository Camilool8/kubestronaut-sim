<!-- options-digest: aad77fdf76c6 -->

## Question

Las aplicaciones informan de timeouts DNS intermitentes de EXACTAMENTE 5 segundos bajo carga. ¿Cuál es la causa clásica?

## Options

- Un cable de red defectuoso en uno de los nodos
- CoreDNS es lento bajo cualquier carga
- TTL cero en los registros devueltos por el upstream
- Carrera de conntrack entre consultas UDP paralelas

## Solution

**Carrera de conntrack entre consultas UDP paralelas** es la respuesta correcta: Los "5 segundos malditos": drops provocados por una carrera de inserción en conntrack con UDP. NodeLocal DNSCache elimina NAT de la ruta y utiliza TCP hacia el upstream; es la corrección estructural más recomendada.
