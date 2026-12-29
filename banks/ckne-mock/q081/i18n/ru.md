<!-- options-digest: 766bb16132bf -->

## Question

Что делает поле internalTrafficPolicy: Local у Service?

## Options

- Блокирует весь трафик извне кластера
- Заменяет CoreDNS
- Шлёт только на endpoints узла клиента
- Включает внутренний mTLS

## Solution

**Шлёт только на endpoints узла клиента** — правильный ответ: Это внутренний аналог externalTrafficPolicy. Он полезен для per-node daemons, например log agent или node-local cache, когда каждый pod должен обращаться к экземпляру на своём узле, уменьшая hops и задержку.
