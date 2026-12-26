<!-- options-digest: 0fdc07936603 -->

## Question

Что добавляет ClusterNetworkPolicy по сравнению с традиционной NetworkPolicy?

## Options

- Firewall только для интернета
- Заменяет RBAC для сетевого трафика
- Cluster scope, priority и actions Accept/Deny/Pass
- Ничего; это только новое имя NetworkPolicy

## Solution

**Cluster scope, priority и actions Accept/Deny/Pass** — правильный ответ: Уровень Admin предоставляет администраторам guardrails, которые пользователи не могут переопределить, например запрет egress к cloud metadata. Уровень Baseline задаёт cluster default, если ни одна NetworkPolicy не выбирает pod. Порядок: Admin → NetworkPolicy → Baseline. Она заменяет прежние AdminNetworkPolicy и BaselineAdminNetworkPolicy.
