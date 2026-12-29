<!-- options-digest: 6e178d67a92c -->

## Question

En Cilium Cluster Mesh, ¿cuál es el requisito de red fundamental entre los clusters conectados?

## Options

- Un único etcd compartido entre los clusters
- PodCIDR sin solapamiento, nodos alcanzables
- Todos los clusters en la misma zona de disponibilidad
- La misma versión exacta del kernel en todos los nodos

## Solution

**PodCIDR sin solapamiento, nodos alcanzables** es la respuesta correcta: Cluster Mesh requiere CIDR de pods no superpuestos, `cluster.id`/`cluster.name` únicos y alcance mutuo entre nodos. Con ello se obtiene descubrimiento global de servicios, balanceo entre clusters y políticas entre clusters.
