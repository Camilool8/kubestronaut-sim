<!-- options-digest: 7c7c9b657a80 -->

## Question

Para um cluster dual-stack (IPv4 + IPv6), o que é necessário configurar?

## Options

- Apenas trocar o CNI
- Dual-stack não é suportado no Kubernetes
- Somente adicionar registros AAAA no CoreDNS
- Dois blocos CIDR para pods e Services

## Solution

**Dois blocos CIDR para pods e Services** é a resposta correta: Dual-stack exige CIDRs duplos no control plane (`--cluster-cidr` e `--service-cluster-ip-range`, dois blocos cada), um CNI compatível e, por Service, o campo `ipFamilyPolicy` (SingleStack, PreferDualStack, RequireDualStack) + `ipFamilies`. Pods recebem um IP de cada família em `status.podIPs`.
