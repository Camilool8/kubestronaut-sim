<!-- options-digest: 95d57df659d8 -->

## Question

Вы отправляете ping на ClusterIP Service и не получаете ответа, но curl на порт Service работает нормально. Почему?

## Options

- Для ICMP требуется NodePort
- Service сломан, а curl использует кэш
- VIP реализован правилами DNAT и не назначен интерфейсу, который мог бы отвечать на ICMP
- Firewall блокирует curl

## Solution

**VIP реализован правилами DNAT и не назначен интерфейсу, который мог бы отвечать на ICMP** — правильный ответ: Ловушка диагностики: VIP не назначен реальному интерфейсу; iptables, nftables или eBPF обрабатывают только `VIP:port`. Проверяйте Service через `nc -zv` или `curl`, а не через ping.
