<!-- options-digest: 4d22d36d975e -->

## Question

ما دور GatewayClass في Gateway API؟

## Options

- تسمية controller الذي ينفذ Gateways
- تجميع HTTPRoutes حسب الإصدار
- تعريف شهادات TLS
- استبدال IngressClass إلزامياً في كل الكلاستر

## Solution

**تسمية controller الذي ينفذ Gateways** هي الإجابة الصحيحة: `GatewayClass` مورد cluster-scoped يحدد من ينفذ Gateway عبر `controllerName`. يمكن أن يملك الكلاستر classes متعددة، مثل internal وexternal وmesh، ويشير كل Gateway إلى واحدة منها.
