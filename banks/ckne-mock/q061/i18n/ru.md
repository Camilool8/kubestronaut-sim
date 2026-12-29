<!-- options-digest: 7c7c9b657a80 -->

## Question

Что требуется настроить для dual-stack кластера IPv4 + IPv6?

## Options

- Только заменить CNI
- Kubernetes не поддерживает dual-stack
- Только добавить AAAA-записи в CoreDNS
- Два блока CIDR для pods и Services

## Solution

**Два блока CIDR для pods и Services** — правильный ответ: Dual-stack требует двух CIDRs в control plane (`--cluster-cidr` и `--service-cluster-ip-range`, по два блока в каждом), совместимого CNI и полей `ipFamilyPolicy` (SingleStack, PreferDualStack, RequireDualStack) и `ipFamilies` для каждого Service. Pods получают IP каждой family в `status.podIPs`.
