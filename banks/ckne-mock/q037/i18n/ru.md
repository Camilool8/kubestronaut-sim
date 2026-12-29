<!-- options-digest: 9aa269be219a -->

## Question

В чём различие между двумя ingress rules?

```
(A) - from: [{namespaceSelector: X}, {podSelector: Y}]
(B) - from: [{namespaceSelector: X, podSelector: Y}]
```

## Options

- (B) синтаксически недействительно и отклоняется apiserver
- Они идентичны
- (A) означает OR между ними; (B) означает AND
- (A) применяется только к egress, а (B) — только к ingress

## Solution

**(A) означает OR между ними; (B) означает AND** — правильный ответ: Отдельные элементы списка `from` являются альтернативами OR; поля в одном элементе являются совместными условиями AND, поэтому (B) выбирает только pods Y внутри namespaces X. Один дополнительный дефис полностью меняет область доступа.
