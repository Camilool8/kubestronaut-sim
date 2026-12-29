<!-- options-digest: 1f3a590d219c -->

## Question

Какой ресурс Istio реализует авторизацию L7, например чтобы только ServiceAccount «frontend» мог вызвать GET /api у сервиса «backend»?

## Options

- RBAC Role + RoleBinding
- PodSecurityPolicy
- Нативная NetworkPolicy с полем httpRules для каждого method
- AuthorizationPolicy с principals и операциями

## Solution

**AuthorizationPolicy с principals и операциями** — правильный ответ: `AuthorizationPolicy` проверяет mTLS identity — principal SPIFFE, методы, paths и headers — и выполняет L7-авторизацию для workload; это записывается через `from.source.principals` и `to.operation`. Нативная NetworkPolicy работает только на L3/L4; RBAC управляет API, а не трафиком service-to-service.
