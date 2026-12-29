<!-- options-digest: 8f3c9e89de94 -->

## Question

En Inference Extension, ¿cómo envía HTTPRoute el tráfico a un InferencePool en lugar de a un Service?

## Options

- Un backendRefs de kind InferencePool
- Mediante una annotation inference=true
- Sustituyendo Gateway por un DaemonSet
- Es imposible; backendRefs solo acepta Service

## Solution

**Un backendRefs de kind InferencePool** es la respuesta correcta: `backendRefs` es extensible mediante group/kind. Al apuntar a InferencePool, la decisión final del endpoint abandona el balanceo clásico y pasa al EPP (métricas de cola/KV-cache/LoRA).
