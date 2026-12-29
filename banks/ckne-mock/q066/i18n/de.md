<!-- options-digest: 345e409cfe0d -->

## Question

Was ist der schnellste Test, um DNS und Basis-Konnektivität eines neuen Clusters auf einmal zu validieren?

## Options

- ping 8.8.8.8 von Ihrem Rechner
- kubectl get nodes -o wide mit INTERNAL-IP und Version
- nslookup des Service kubernetes aus einem Pod
- kubectl top pods --containers über ganz kube-system

## Solution

**nslookup des Service kubernetes aus einem Pod** ist die richtige Antwort: Der Einzeiler `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` erstellt einen Pod, löst `kubernetes.default.svc.cluster.local` auf (testet resolv.conf, CoreDNS und den kube-dns-Service) und räumt sich selbst weg. Fehler hier zeigen direkt aufs DNS-/CNI-Subsystem.
