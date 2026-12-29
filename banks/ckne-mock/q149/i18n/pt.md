<!-- options-digest: 8f3c9e89de94 -->

## Question

Na Inference Extension, como o HTTPRoute envia tráfego para um InferencePool em vez de um Service?

## Options

- Um backendRefs de kind InferencePool
- Via annotation inference=true
- Trocando o Gateway por um DaemonSet
- Impossível; backendRefs só aceita Service

## Solution

**Um backendRefs de kind InferencePool** é a resposta correta: `backendRefs` é extensível por group/kind. Apontando ao InferencePool, a decisão final de endpoint sai do balanceamento clássico e vai para o EPP (métricas de fila/KV-cache/LoRA).
