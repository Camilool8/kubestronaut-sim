<!-- options-digest: e4582c57a92c -->

## Question

Welcher Befehl zeigt die Connection-Tracking-Einträge (NAT/State), um zu prüfen, wo die Verbindung eines Pods übersetzt wird?

## Options

- free -m
- lsof -i
- systemctl status conntrack
- conntrack -L

## Solution

**conntrack -L** ist die richtige Antwort: `conntrack -L` listet die Kernel-Conntrack-Tabelle (gefiltert mit `grep <pod-IP>`): Man sieht das Original-Tupel (Pod→ClusterIP) und das übersetzte (Pod→Endpoint) nach dem DNAT des kube-proxy — essenziell, um das Service-NAT zu bestätigen.
