<!-- options-digest: 1f3a590d219c -->

## Question

Qual recurso do Istio implementa autorização L7 (ex.: só o ServiceAccount "frontend" pode chamar GET /api no serviço "backend")?

## Options

- RBAC Role + RoleBinding
- PodSecurityPolicy
- NetworkPolicy nativa com um campo httpRules por método
- AuthorizationPolicy com principals e operações

## Solution

**AuthorizationPolicy com principals e operações** é a resposta correta: A `AuthorizationPolicy` avalia a identidade mTLS (principal SPIFFE), métodos, paths e headers — autorização L7 por workload, escrita com `from.source.principals` e `to.operation`. NetworkPolicy nativa é apenas L3/L4; RBAC controla a API, não o tráfego entre serviços.
