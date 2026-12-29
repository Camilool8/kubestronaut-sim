<!-- options-digest: 82c60d40123d -->

## Question

Ein neuer Node bleibt NotReady mit "container runtime network not ready: cni plugin not initialized". Was prüfen Sie?

## Options

- Ob etcd kompaktiert und ohne Speicher-Alarme ist
- Ob der Node eine GPU hat
- Ob das CNI dort läuft und konfiguriert ist
- Ob kube-scheduler auf dem Node läuft

## Solution

**Ob das CNI dort läuft und konfiguriert ist** ist die richtige Antwort: Diese Condition heißt: Das Kubelet fand kein funktionierendes CNI — meist startete der CNI-Pod (DaemonSet) nicht (Taints, Image-Pull) oder schrieb keine Config. Ohne CNI laufen nur hostNetwork-Pods.
