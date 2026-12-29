<!-- options-digest: 95d57df659d8 -->

## Question

kube-proxy tourne en mode iptables. Vous pinguez le ClusterIP d'un Service sans réponse, mais curl sur le port du Service marche parfaitement. Pourquoi ?

## Options

- L'ICMP exige NodePort
- Le Service est cassé et curl utilise un cache
- Les VIPs sont des règles DNAT, sans interface répondant à l'ICMP
- Le pare-feu bloque curl

## Solution

**Les VIPs sont des règles DNAT, sans interface répondant à l'ICMP** est la bonne réponse : Piège du dépannage : dans ce mode, le VIP n'est attaché à aucune interface ; les règles iptables ne traduisent que `VIP:port`. En mode IPVS, le VIP est porté par une interface dummy et peut donc répondre. Testez les Services avec `nc -zv`/`curl`, jamais avec ping.
