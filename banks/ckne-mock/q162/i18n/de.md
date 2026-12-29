<!-- options-digest: 8b650e7992bc -->

## Question

Das Dashboard zeigt eine NXDOMAIN-Explosion in CoreDNS; das Team vermutet einen Angriff. Die Queries sehen aus wie api.stripe.com.default.svc.cluster.local. Korrekte Diagnose?

## Options

- CoreDNS hat keinen Speicher mehr
- CoreDNS wurde kompromittiert
- Ein DNS-Tunneling-Angriff
- Normale ndots:5-Expansion

## Solution

**Normale ndots:5-Expansion** ist die richtige Antwort: Vor dem "Angriff!"-Ruf das SUFFIX der fehlgeschlagenen Queries ansehen: externe Namen + Search-Domains = ndots-Expansion mit legitimen NXDOMAINs vor der richtigen Antwort. Optimierbar per FQDN (Punkt am Ende) oder niedrigerem ndots.
