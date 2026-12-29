<!-- options-digest: e764116526cf -->

## Question

Necesita exponer una base de datos PostgreSQL (TCP/5432) mediante un Gateway, con enrutamiento L4. ¿Qué recurso de Gateway API utiliza?

## Options

- TCPRoute
- UDPRoute
- HTTPRoute con un match de path /postgres
- GRPCRoute

## Solution

**TCPRoute** es la respuesta correcta: `TCPRoute`, conectado a un listener TCP del Gateway, enruta conexiones TCP arbitrarias hacia backendRefs, sin semántica HTTP. También existen `UDPRoute`, `TLSRoute` (SNI) y `GRPCRoute`. Bases de datos, colas y protocolos propietarios utilizan TCPRoute.
