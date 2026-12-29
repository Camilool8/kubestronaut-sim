<!-- options-digest: 968116eeddb2 -->

## Question

kube-proxy работает в режиме iptables. Вы отправляете ping на ClusterIP Service и не получаете ответа, но curl на порт Service работает нормально. Почему?

## Options

- Для ICMP требуется NodePort
- Service сломан, а curl использует кэш
- VIP — это только правила DNAT
- Firewall блокирует curl

## Solution

**VIP — это только правила DNAT** — правильный ответ: Ловушка диагностики: в этом режиме VIP не назначен ни одному интерфейсу; правила iptables обрабатывают только `VIP:port`. В режиме IPVS VIP находится на dummy-интерфейсе, поэтому может отвечать. Проверяйте Service через `nc -zv` или `curl`, а не через ping.
