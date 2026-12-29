<!-- options-digest: 4d22d36d975e -->

## Question

Qual é o papel do GatewayClass no Gateway API?

## Options

- Nomear o controlador que implementa os Gateways
- Agrupar HTTPRoutes por versão
- Definir certificados TLS
- Substituir o IngressClass obrigatoriamente em todo cluster

## Solution

**Nomear o controlador que implementa os Gateways** é a resposta correta: O `GatewayClass` (cluster-scoped) diz QUEM implementa: `controllerName` aponta o controlador (ex.: istio.io/gateway-controller, gateway.envoyproxy.io/...). Um cluster pode ter várias classes (interno, externo, mesh) e cada Gateway referencia uma.
