<!-- options-digest: 95d57df659d8 -->

## Question

kube-proxy funciona en modo iptables. Hace ping al ClusterIP de un Service y no recibe respuesta, pero curl al puerto del Service funciona perfectamente. ¿Por qué?

## Options

- ICMP requiere NodePort
- El Service está roto y curl utiliza una caché
- Los VIP son reglas DNAT, sin una interfaz que responda ICMP
- El firewall bloquea curl

## Solution

**Los VIP son reglas DNAT, sin una interfaz que responda ICMP** es la respuesta correcta: Trampa de troubleshooting: en este modo el VIP no está asignado a ninguna interfaz; las reglas de iptables solo traducen `VIP:port`. En modo IPVS el VIP sí está en una interfaz dummy, así que puede responder. Pruebe los Services con `nc -zv`/`curl`, nunca con ping.
