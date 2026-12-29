<!-- options-digest: 90d8f40f6e46 -->

## Question

Wie machen Sie in Cilium Cluster Mesh einen Service in allen verbundenen Clustern verfügbar und balanciert?

## Options

- Die Annotation service.cilium.io/global
- Per NodePort auf allen Nodes exponieren
- Den ClusterIP manuell kopieren
- Nur über einen zwischen den Clustern geteilten Ingress

## Solution

**Die Annotation service.cilium.io/global** ist die richtige Antwort: Bei gleichem Namen und Namespace in jedem Cluster und der global-Annotation ("true") mergt Cilium die Backends aller Cluster ins Balancing. Extras: `service.cilium.io/affinity: local` bevorzugt lokale Endpoints, mit automatischem Failover auf entfernte.
