<!-- options-digest: ae81dfac22c9 -->

## Question

¿Cuál es la finalidad de NodeLocal DNSCache?

## Options

- Bloquear consultas externas
- Cachear DNS en cada nodo
- Sustituir CoreDNS
- Servir únicamente registros PTR

## Solution

**Cachear DNS en cada nodo** es la respuesta correcta: NodeLocal DNSCache (un DaemonSet) intercepta las consultas en el propio nodo mediante una IP link-local (por ejemplo, 169.254.20.10), responde desde la caché y utiliza TCP hacia CoreDNS, mitigando las clásicas condiciones de carrera de conntrack con DNS/UDP.
