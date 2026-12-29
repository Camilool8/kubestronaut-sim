<!-- options-digest: 90d8f40f6e46 -->

## Question

Как сделать Service доступным и сбалансированным во всех соединённых кластерах Cilium Cluster Mesh?

## Options

- Annotation service.cilium.io/global
- Опубликовать через NodePort на всех узлах
- Вручную скопировать ClusterIP
- Только через общий для кластеров Ingress

## Solution

**Annotation service.cilium.io/global** — правильный ответ: При одинаковых name и namespace во всех кластерах и global annotation Cilium объединяет backends всех кластеров в балансировку. Дополнительно `service.cilium.io/affinity: local` предпочитает endpoints локального кластера и автоматически переключается на удалённые при отказе локальных.
