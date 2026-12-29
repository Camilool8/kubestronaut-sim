<!-- options-digest: 7c7c9b657a80 -->

## Question

Pour un cluster dual-stack (IPv4 + IPv6), que faut-il configurer ?

## Options

- Juste changer de CNI
- Le dual-stack n'est pas supporté dans Kubernetes
- Seulement ajouter des AAAA à CoreDNS
- Deux blocs CIDR pour les pods et les Services

## Solution

**Deux blocs CIDR pour les pods et les Services** est la bonne réponse : Le dual-stack exige des CIDR doubles dans le control plane (`--cluster-cidr` et `--service-cluster-ip-range`, deux blocs chacun), un CNI compatible et, par Service, le champ `ipFamilyPolicy` (SingleStack, PreferDualStack, RequireDualStack) + `ipFamilies`. Les pods reçoivent une IP de chaque famille dans `status.podIPs`.
