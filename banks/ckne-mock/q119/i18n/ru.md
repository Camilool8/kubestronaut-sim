<!-- options-digest: a8f5ec95ce5b -->

## Question

Какие группы метрик Hubble может экспортировать в Prometheus при включённом hubble.metrics?

## Options

- Только использование CPU
- dns, drop, tcp, flow, icmp, httpV2
- Метрики cloud billing
- Только текстовые logs

## Solution

**dns, drop, tcp, flow, icmp, httpV2** — правильный ответ: При `hubble.metrics.enabled={dns,drop,tcp,flow,icmp,httpV2}` Hubble публикует series по namespace/workload: DNS queries/errors, причины drops (policy, CT), TCP flags и HTTP codes/latencies — основу сетевых dashboards Grafana/Cilium.
