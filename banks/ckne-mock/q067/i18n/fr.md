<!-- options-digest: 2dcd4d1d953f -->

## Question

Entre deux pods, le ping (ICMP) passe, mais les connexions TCP sur 8080 échouent. Quelle est la cause la plus probable ?

## Options

- Une NetworkPolicy L4, ou un problème de MTU
- ICMP est désactivé dans le kernel des deux nœuds
- Le DNS est tombé dans le namespace du pod
- Le pod a besoin de privilèges root

## Solution

**Une NetworkPolicy L4, ou un problème de MTU** est la bonne réponse : Un petit ICMP traverse des chemins qui jettent les gros paquets (MTU), et les policies traitent les protocoles différemment. Testez avec `nc -zv`, comparez petits vs gros payloads (un `curl` de gros fichier pend-il ?) et revoyez les policies L4.
