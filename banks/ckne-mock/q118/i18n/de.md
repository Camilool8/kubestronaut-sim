<!-- options-digest: c2cb01abf1ee -->

## Question

Welches Manifest isoliert alle Pods eines Namespace vollständig (kein Ingress UND kein Egress erlaubt)?

## Options

- Alle Services löschen
- Nur policyTypes: [Ingress] mit podSelector: {}
- podSelector: {}, policyTypes: [Ingress, Egress], keine Regeln
- podSelector: {} mit deklariertem ingress: [{}] und egress: [{}]

## Solution

**podSelector: {}, policyTypes: [Ingress, Egress], keine Regeln** ist die richtige Antwort: Alles selektieren und beide policyTypes ohne Regeln deklarieren = totales Default-Deny. Die Variante mit `[{}]` erlaubt alles (eine leere Regel matcht jede Quelle/jedes Ziel) — die klassische Prüfungsfalle. Danach wird jeder Zugriff per Zusatz-Policy gewährt.
