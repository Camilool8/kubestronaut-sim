<!-- options-digest: 1f3a590d219c -->

## Question

¿Qué recurso de Istio implementa autorización L7 (por ejemplo, que solo el ServiceAccount "frontend" pueda llamar GET /api en el servicio "backend")?

## Options

- RBAC Role + RoleBinding
- PodSecurityPolicy
- NetworkPolicy nativa con un campo httpRules por método
- AuthorizationPolicy con principals y operaciones

## Solution

**AuthorizationPolicy con principals y operaciones** es la respuesta correcta: `AuthorizationPolicy` evalúa la identidad mTLS (principal SPIFFE), métodos, paths y headers: autorización L7 por workload, escrita con `from.source.principals` y `to.operation`. NetworkPolicy nativa solo opera en L3/L4; RBAC controla la API, no el tráfico entre servicios.
