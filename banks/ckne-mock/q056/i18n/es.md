<!-- options-digest: 4323a64d7526 -->

## Question

Al utilizar Multus con redes secundarias en varios nodos, ¿por qué el IPAM whereabouts es preferible a host-local?

## Options

- Porque host-local requiere DHCP externo
- Porque host-local puede repetir una IP en dos nodos
- Porque es más rápido en todas las operaciones CNI ADD y DEL
- Porque whereabouts solo admite IPv6

## Solution

**Porque host-local puede repetir una IP en dos nodos** es la respuesta correcta: `host-local` mantiene el estado únicamente en el disco del nodo; dos nodos pueden entregar la misma IP en la red secundaria. `whereabouts` registra las asignaciones en CRD del cluster, garantizando la unicidad de todo el rango entre todos los nodos.
