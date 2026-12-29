<!-- options-digest: 8f3c9e89de94 -->

## Question

Wie schickt in der Inference Extension die HTTPRoute Traffic an einen InferencePool statt an einen Service?

## Options

- backendRefs-Eintrag vom Kind InferencePool
- Per Annotation inference=true
- Das Gateway gegen ein DaemonSet tauschen
- Unmöglich; backendRefs akzeptiert nur Service

## Solution

**backendRefs-Eintrag vom Kind InferencePool** ist die richtige Antwort: `backendRefs` ist per group/kind erweiterbar (inference.networking.x-k8s.io, kind: InferencePool). Zeigt es auf den Pool, wandert die finale Endpoint-Wahl vom klassischen Balancing zum EPP (Queue-/KV-Cache-/LoRA-Metriken).
