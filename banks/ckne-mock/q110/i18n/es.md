<!-- options-digest: 3e7a79ade530 -->

## Question

En Istio, ¿qué recurso y modo obligan a que TODO el tráfico recibido por los workloads de un namespace utilice mTLS, rechazando conexiones en texto claro?

## Options

- NetworkPolicy con un campo tls
- Gateway con allowInsecure: false
- PeerAuthentication con STRICT
- DestinationRule con tls: DISABLE

## Solution

**PeerAuthentication con STRICT** es la respuesta correcta: `PeerAuthentication STRICT` (por namespace o para todo el mesh) hace que sidecars/ztunnel acepten únicamente mTLS. El modo PERMISSIVE (predeterminado) acepta ambos, útil durante una migración pero debe cerrarse en producción.
