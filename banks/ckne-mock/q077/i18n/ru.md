<!-- options-digest: 4935aab6705e -->

## Question

Как заставить Service кластера балансировать на ВНЕШНИЙ backend с фиксированными IP, например legacy database 192.168.10.5:5432, сохранив внутреннее DNS-имя?

## Options

- Service без selector + ручной EndpointSlice
- Установить базу данных в кластере как StatefulSet
- Это невозможно без переписывания kube-proxy
- Использовать hostNetwork

## Solution

**Service без selector + ручной EndpointSlice** — правильный ответ: Service без `selector` не создаёт endpoints автоматически; вручную создайте `EndpointSlice` с label kubernetes.io/service-name и внешними IP. В отличие от ExternalName/CNAME здесь есть реальный VIP и балансировка.
