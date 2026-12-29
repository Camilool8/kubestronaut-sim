<!-- options-digest: 97b96e1ea3d0 -->

## Question

Was ist LoRA-aware Routing in Inference-Gateways?

## Options

- Nur NVIDIA-GPUs verwenden
- Replikas mit geladenem Adapter bevorzugen
- Antworten komprimieren
- Per Prompt-Hash über alle Replikas balancieren

## Solution

**Replikas mit geladenem Adapter bevorzugen** ist die richtige Antwort: Server wie vLLM melden, welche LoRA-Adapter geladen sind. Der Endpoint Picker bevorzugt Replikas mit heißem Adapter — Adapter-Swaps kosten GPU-Zeit und verschlechtern die Latenz für alle in der Queue.
