<!-- options-digest: c826caed7328 -->

## Question

Приложение сообщает о высокой задержке между двумя сервисами. node_netstat_Tcp_RetransSegs быстро растёт на задействованных узлах. Что это означает?

## Options

- Потерю пакетов где-то на пути
- Медленную работу DNS
- Необходимость compaction etcd
- Недостаточное число replicas Deployment

## Solution

**Потерю пакетов где-то на пути** — правильный ответ: Retransmissions TCP означают потерю пакетов на пути (MTU или fragmentation, заполненные queues, неисправный link). Частая причина — неверный MTU при overlay, поскольку VXLAN добавляет около 50 bytes. Проверьте через `ping -M do -s 1472`, `tcpdump` и MTU CNI.
