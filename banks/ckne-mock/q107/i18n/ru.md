<!-- options-digest: 5ba274bad91b -->

## Question

Что добавляет ClusterNetworkPolicy по сравнению с традиционной NetworkPolicy?

## Options

- Firewall только для интернета
- Заменяет RBAC для сетевого трафика
- Cluster scope, priority и Deny/Pass
- Ничего; это только новое имя NetworkPolicy

## Solution

**Cluster scope, priority и Deny/Pass** — правильный ответ: Уровень Admin предоставляет администраторам guardrails, которые пользователи не могут переопределить, например запрет egress к cloud metadata. Уровень Baseline задаёт cluster default, если ни одна NetworkPolicy не выбирает pod. Порядок: Admin → NetworkPolicy → Baseline. Её rules используют actions `Accept`, `Deny` и `Pass`. Она заменяет прежние AdminNetworkPolicy и BaselineAdminNetworkPolicy.
