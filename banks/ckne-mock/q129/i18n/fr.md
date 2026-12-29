<!-- options-digest: 968116eeddb2 -->

## Question

kube-proxy tourne en mode iptables. Vous pinguez le ClusterIP d'un Service sans réponse, mais curl sur le port du Service marche parfaitement. Pourquoi ?

## Options

- L'ICMP exige NodePort
- Le Service est cassé et curl utilise un cache
- Le VIP n'existe qu'en règles DNAT
- Le pare-feu bloque curl

## Solution

**Le VIP n'existe qu'en règles DNAT** est la bonne réponse : Piège du dépannage : dans ce mode, le VIP n'est attaché à aucune interface ; les règles iptables ne traduisent que `VIP:port`. En mode IPVS, le VIP est porté par une interface dummy et peut donc répondre. Testez les Services avec `nc -zv`/`curl`, jamais avec ping.
