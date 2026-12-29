<!-- options-digest: 8f3c9e89de94 -->

## Question

Dans l'Inference Extension, comment l'HTTPRoute envoie-t-elle le trafic vers un InferencePool au lieu d'un Service ?

## Options

- Une entrée backendRefs de kind InferencePool
- Via une annotation inference=true
- En remplaçant le Gateway par un DaemonSet
- Impossible ; backendRefs n'accepte que Service

## Solution

**Une entrée backendRefs de kind InferencePool** est la bonne réponse : `backendRefs` est extensible par group/kind (inference.networking.x-k8s.io, kind: InferencePool). En pointant le pool, la décision finale d'endpoint quitte le balancing classique pour l'EPP (métriques queue/KV-cache/LoRA).
