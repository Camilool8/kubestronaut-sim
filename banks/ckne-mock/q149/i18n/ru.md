<!-- options-digest: 8f3c9e89de94 -->

## Question

Как в Inference Extension HTTPRoute направляет трафик в InferencePool вместо Service?

## Options

- Запись backendRefs с kind InferencePool
- Через annotation inference=true
- Заменой Gateway на DaemonSet
- Это невозможно: backendRefs принимает только Service

## Solution

**Запись backendRefs с kind InferencePool** — правильный ответ: Поле `backendRefs` расширяемо через group/kind. Когда оно указывает на InferencePool, окончательный выбор endpoint выполняет EPP с учётом очереди, KV-cache, LoRA и других метрик вместо классического балансирования.
