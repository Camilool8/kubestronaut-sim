<!-- options-digest: 2e0626d7c8e8 -->

## Question

Endpoints korrekt, Pod-zu-Pod per IP klappt, aber ClusterIP-Zugriff scheitert von allen Pods EINES bestimmten Nodes. Hauptverdächtiger?

## Options

- CoreDNS ist auf allen Replikas ausgefallen
- kube-proxy dort programmiert keine Regeln
- Der Namespace wird im Hintergrund gelöscht
- Das Container-Image ist falsch

## Solution

**kube-proxy dort programmiert keine Regeln** ist die richtige Antwort: ClusterIP wird PRO NODE materialisiert (iptables/IPVS/eBPF). Erreicht ein einzelner Node keine VIPs, ist die lokale Programmierung defekt: kube-proxy crasht, Regeln nicht synchronisiert oder lokale Firewall. `iptables-save | grep <svc>` zwischen Nodes vergleichen.
