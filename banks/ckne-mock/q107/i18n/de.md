<!-- options-digest: 0fdc07936603 -->

## Question

Was ergänzt ClusterNetworkPolicy gegenüber der traditionellen NetworkPolicy?

## Options

- Nur eine Firewall fürs Internet
- Ersetzt RBAC für Netzwerk-Traffic
- Cluster-Scope, Priorität und Accept/Deny/Pass-Aktionen
- Nichts, nur eine Umbenennung der NetworkPolicy

## Solution

**Cluster-Scope, Priorität und Accept/Deny/Pass-Aktionen** ist die richtige Antwort: Der Admin-Tier gibt Admins nicht überschreibbare Leitplanken (z. B. "nie Egress zu Cloud-Metadata erlauben"), ausgewertet VOR den User-NetworkPolicies; der Baseline-Tier definiert den Cluster-Default, wenn keine NetworkPolicy den Pod auswählt. Reihenfolge: Admin → NetworkPolicy → Baseline. Sie ersetzt die früheren AdminNetworkPolicy und BaselineAdminNetworkPolicy.
