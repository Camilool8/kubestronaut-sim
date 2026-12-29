<!-- options-digest: e764116526cf -->

## Question

Sie müssen eine PostgreSQL-Datenbank (TCP/5432) über ein Gateway mit L4-Routing exponieren. Welche Gateway-API-Ressource?

## Options

- TCPRoute
- UDPRoute
- HTTPRoute mit einem Path-Match /postgres
- GRPCRoute

## Solution

**TCPRoute** ist die richtige Antwort: `TCPRoute`, an einen TCP-Listener des Gateways gehängt, routet beliebige TCP-Verbindungen zu backendRefs — ohne HTTP-Semantik. Es gibt auch `UDPRoute`, `TLSRoute` (SNI) und `GRPCRoute`. Datenbanken, Queues und proprietäre Protokolle nutzen TCPRoute.
