<!-- options-digest: 4d22d36d975e -->

## Question

Какова роль GatewayClass в Gateway API?

## Options

- Называть controller, реализующий Gateways
- Группировать HTTPRoutes по версии
- Определять TLS-сертификаты
- Обязательно заменять IngressClass во всём кластере

## Solution

**Называть controller, реализующий Gateways** — правильный ответ: `GatewayClass`, ресурс уровня кластера, указывает, КТО реализует Gateway: `controllerName` ссылается на controller, например istio.io/gateway-controller или gateway.envoyproxy.io/.... В кластере может быть несколько classes — internal, external, mesh — и каждый Gateway ссылается на одну.
