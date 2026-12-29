<!-- options-digest: 302473b5ee99 -->

## Question

Después de migrar Calico de VXLAN a IPIP, el tráfico de pods entre nodos dejó de funcionar SOLO en el entorno cloud. ¿Cuál es la causa probable?

## Options

- El cloud bloquea el protocolo 4
- La MTU aumentó por sí sola
- IPIP ya no existe
- kube-proxy no funciona con IPIP

## Solution

**El cloud bloquea el protocolo 4** es la respuesta correcta: La encapsulación IPIP no utiliza puertos; es el protocolo IP número 4. Los security groups que filtran por TCP/UDP pueden descartarlo silenciosamente. VXLAN (UDP 4789/8472) suele pasar. Permita el protocolo 4 o vuelva a VXLAN.
