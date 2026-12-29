<!-- options-digest: e4582c57a92c -->

## Question

Какая команда показывает записи отслеживания соединений NAT/state, чтобы определить, как преобразуется соединение pod?

## Options

- free -m
- lsof -i
- systemctl status conntrack
- conntrack -L

## Solution

**conntrack -L** — правильный ответ: `conntrack -L` выводит таблицу connection tracking ядра (отфильтруйте её через `grep <pod-IP>`): исходный tuple (pod→ClusterIP) и преобразованный tuple (pod→endpoint) после DNAT kube-proxy. Это необходимо для подтверждения, что NAT Service выполняется.
