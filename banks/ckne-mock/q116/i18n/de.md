<!-- options-digest: 4661d5656d06 -->

## Question

Wie validiert man zusätzlich zur Workload-mTLS-Identität ENDNUTZER-JWTs auf Requests an einen Istio-Service?

## Options

- RequestAuthentication plus AuthorizationPolicy
- Native NetworkPolicy mit einem eigenen jwt-Feld
- Basic Auth in einer ConfigMap
- Validierung nur im Frontend, vor dem Gateway

## Solution

**RequestAuthentication plus AuthorizationPolicy** ist die richtige Antwort: `RequestAuthentication` definiert die Token-Validierung (issuer, JWKS); allein lehnt es nur UNGÜLTIGE Tokens ab. Erst die `AuthorizationPolicy` mit `requestPrincipals: ["*"]` verlangt ein gültiges Token — die zwei Ebenen (Workload + User) ergänzen sich.
