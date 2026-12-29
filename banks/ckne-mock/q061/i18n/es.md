<!-- options-digest: 7c7c9b657a80 -->

## Question

Para un cluster dual-stack (IPv4 + IPv6), ¿qué se debe configurar?

## Options

- Solo cambiar el CNI
- Kubernetes no admite dual-stack
- Únicamente añadir registros AAAA a CoreDNS
- Dos bloques CIDR para pods y Services

## Solution

**Dos bloques CIDR para pods y Services** es la respuesta correcta: Dual-stack requiere CIDR dobles en el control plane (`--cluster-cidr` y `--service-cluster-ip-range`, dos bloques cada uno), un CNI compatible y, para cada Service, el campo `ipFamilyPolicy` (SingleStack, PreferDualStack, RequireDualStack) más `ipFamilies`. Los pods reciben una IP de cada familia en `status.podIPs`.
