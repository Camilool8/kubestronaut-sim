<!-- options-digest: 2e0626d7c8e8 -->

## Question

Endpoints corrects, pod-à-pod par IP OK, mais l'accès via ClusterIP échoue depuis tous les pods d'UN nœud précis. Suspect principal ?

## Options

- CoreDNS est tombé sur toutes les répliques
- Son kube-proxy ne programme pas les règles
- Le namespace est en cours de suppression
- L'image du conteneur est mauvaise

## Solution

**Son kube-proxy ne programme pas les règles** est la bonne réponse : Le ClusterIP est matérialisé PAR NŒUD (iptables/IPVS/eBPF). Si un seul nœud n'atteint pas les VIPs, la programmation locale est cassée : kube-proxy en crash, règles non synchronisées ou pare-feu local. Comparez `iptables-save | grep <svc>` entre nœuds.
