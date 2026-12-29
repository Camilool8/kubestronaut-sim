<!-- options-digest: ae81dfac22c9 -->

## Question

Каково назначение NodeLocal DNSCache?

## Options

- Блокировать внешние запросы
- Кэшировать DNS на каждом узле
- Заменить CoreDNS
- Обслуживать только PTR-записи

## Solution

**Кэшировать DNS на каждом узле** — правильный ответ: NodeLocal DNSCache в виде DaemonSet перехватывает запросы на самом узле через link-local IP, например 169.254.20.10, отвечает из cache и использует TCP к CoreDNS, уменьшая классические races conntrack с DNS/UDP.
