<!-- options-digest: 2dcd4d1d953f -->

## Question

Zwischen zwei Pods funktioniert ping (ICMP), aber TCP-Verbindungen auf Port 8080 scheitern. Was ist die wahrscheinlichste Ursache?

## Options

- Eine L4-NetworkPolicy oder ein MTU-Problem
- ICMP ist im Kernel beider Nodes deaktiviert
- DNS ist im Namespace des Pods ausgefallen
- Der Pod braucht Root-Rechte

## Solution

**Eine L4-NetworkPolicy oder ein MTU-Problem** ist die richtige Antwort: Kleines ICMP passiert Pfade, die große Pakete verwerfen (MTU), und Policies behandeln Protokolle unterschiedlich. Mit `nc -zv` testen, kleine vs. große Payloads vergleichen (hängt `curl` bei größeren Dateien?) und L4-Policies prüfen.
