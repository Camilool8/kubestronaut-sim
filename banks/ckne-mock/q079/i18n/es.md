<!-- options-digest: 77c69b826b8e -->

## Question

¿Qué filtro de HTTPRoute permite añadir un header (por ejemplo, X-Env: prod) a todas las solicitudes reenviadas al backend?

## Options

- requestHeaderModifier
- corsPolicy
- urlRewrite
- responseHeaderModifier

## Solution

**requestHeaderModifier** es la respuesta correcta: El filtro `RequestHeaderModifier` añade, establece o elimina headers en la solicitud (en cambio, `ResponseHeaderModifier` cambia los headers de la respuesta que vuelve al cliente, no los de la solicitud enviada al backend). `URLRewrite` cambia hostname/path; `RequestMirror` duplica el tráfico hacia otro backend.
