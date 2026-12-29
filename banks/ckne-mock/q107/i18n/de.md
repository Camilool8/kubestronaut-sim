<!-- options-digest: 5ba274bad91b -->

## Question

Was ergänzt ClusterNetworkPolicy gegenüber der traditionellen NetworkPolicy?

## Options

- Nur eine Firewall fürs Internet
- Ersetzt RBAC für Netzwerk-Traffic
- Cluster-Scope, Priorität und Deny/Pass
- Nichts, nur eine Umbenennung der NetworkPolicy

## Solution

**Cluster-Scope, Priorität und Deny/Pass** ist die richtige Antwort: Der Admin-Tier gibt Admins nicht überschreibbare Leitplanken (z. B. "nie Egress zu Cloud-Metadata erlauben"), ausgewertet VOR den User-NetworkPolicies; der Baseline-Tier definiert den Cluster-Default, wenn keine NetworkPolicy den Pod auswählt. Reihenfolge: Admin → NetworkPolicy → Baseline. Ihre Regeln kennen die Aktionen `Accept`, `Deny` und `Pass`. Sie ersetzt die früheren AdminNetworkPolicy und BaselineAdminNetworkPolicy.
