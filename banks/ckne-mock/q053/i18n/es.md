<!-- options-digest: c826caed7328 -->

## Question

La aplicación informa de alta latencia entre dos servicios. node_netstat_Tcp_RetransSegs aumenta rápidamente en los nodos implicados. ¿Qué indica esto?

## Options

- Que se pierden paquetes en la ruta
- Que DNS es lento
- Que etcd necesita compactación
- Que al Deployment le faltan réplicas

## Solution

**Que se pierden paquetes en la ruta** es la respuesta correcta: Retransmisiones TCP = pérdida de paquetes en la ruta (MTU o fragmentación, colas llenas, un enlace defectuoso). Un culpable frecuente es una MTU incorrecta con overlay (VXLAN consume unos 50 bytes). Valide con `ping -M do -s 1472`, `tcpdump` y la MTU del CNI.
