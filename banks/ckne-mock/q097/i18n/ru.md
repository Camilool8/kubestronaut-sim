<!-- options-digest: e764116526cf -->

## Question

Нужно опубликовать базу PostgreSQL TCP/5432 через Gateway с маршрутизацией L4. Какой ресурс Gateway API использовать?

## Options

- TCPRoute
- UDPRoute
- HTTPRoute с path match /postgres
- GRPCRoute

## Solution

**TCPRoute** — правильный ответ: `TCPRoute`, подключённый к TCP listener Gateway, маршрутизирует произвольные TCP-соединения к backendRefs без HTTP-семантики. Также существуют `UDPRoute`, `TLSRoute` по SNI и `GRPCRoute`. Для баз данных, queues и proprietary protocols применяется TCPRoute.
