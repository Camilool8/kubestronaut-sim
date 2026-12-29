<!-- options-digest: cde1a742caf0 -->

## Question

Какой способ позволяет проследить запрос на всём пути gateway → service A → service B?

## Options

- Ping с timestamps, синхронизированными NTP
- SNMP polling коммутаторов
- kubectl logs -f на всех pods
- Tracing с передачей traceparent

## Solution

**Tracing с передачей traceparent** — правильный ответ: Распределённый tracing связывает spans каждого hop; без передачи header `traceparent` (W3C Trace Context) spans становятся изолированными. Это правильный инструмент для поиска места возникновения задержки.
