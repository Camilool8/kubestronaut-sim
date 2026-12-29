<!-- options-digest: 97d140e8ccba -->

## Question

No Gateway API, qual a divisão correta de papéis entre Gateway e HTTPRoute?

## Options

- Ambos fazem a mesma coisa, HTTPRoute é apenas o nome novo
- Gateway define regras de roteamento; HTTPRoute define listeners
- Gateway define listeners; HTTPRoute define regras de roteamento
- HTTPRoute substitui o Service; Gateway substitui o Deployment

## Solution

**Gateway define listeners; HTTPRoute define regras de roteamento** é a resposta correta: Modelo orientado a personas: `GatewayClass` (implementação), `Gateway` (infra: listeners, portas, TLS) e `HTTPRoute` (app: matches, filtros, backends). O route referencia o Gateway em `parentRefs` e Services em `backendRefs`.
