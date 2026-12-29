<!-- options-digest: e764116526cf -->

## Question

Você precisa expor um banco PostgreSQL (TCP/5432) através de um Gateway, com roteamento L4. Qual recurso do Gateway API usar?

## Options

- TCPRoute
- UDPRoute
- HTTPRoute com match de path /postgres
- GRPCRoute

## Solution

**TCPRoute** é a resposta correta: `TCPRoute`, anexado a um listener TCP do Gateway, roteia conexões TCP arbitrárias para backendRefs — sem semântica HTTP. Há também `UDPRoute`, `TLSRoute` (SNI) e `GRPCRoute`. Bancos, filas e protocolos proprietários usam TCPRoute.
