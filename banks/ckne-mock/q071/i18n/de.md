<!-- options-digest: 9c855085b060 -->

## Question

Was bewirkt im CoreDNS-Corefile die Zeile `cache 30` im Server-Block?

## Options

- Cacht Antworten für bis zu 30 s
- Limitiert jeden Pod auf 30 Queries
- Erhöht die TTL aller Records auf 30 Minuten
- Erzeugt 30 CoreDNS-Replikas

## Solution

**Cacht Antworten für bis zu 30 s** ist die richtige Antwort: Das `cache`-Plugin speichert Antworten (Erfolg und Denial) bis zur angegebenen Zeit und respektiert niedrigere TTLs. Einer der wirksamsten DNS-Performance-Hebel, neben ausreichend CoreDNS-Replikas.
