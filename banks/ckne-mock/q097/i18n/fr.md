<!-- options-digest: e764116526cf -->

## Question

Vous devez exposer une base PostgreSQL (TCP/5432) à travers un Gateway, avec routage L4. Quelle ressource de la Gateway API ?

## Options

- TCPRoute
- UDPRoute
- HTTPRoute avec un match de path /postgres
- GRPCRoute

## Solution

**TCPRoute** est la bonne réponse : `TCPRoute`, attachée à un listener TCP du Gateway, route des connexions TCP arbitraires vers des backendRefs — sans sémantique HTTP. Il existe aussi `UDPRoute`, `TLSRoute` (SNI) et `GRPCRoute`. Bases, files et protocoles propriétaires : TCPRoute.
