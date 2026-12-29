**Cluster scope, priority and Deny/Pass** is correct: Its Admin tier gives administrators non-overridable guardrails (e.g., "never allow egress to cloud metadata") and its Baseline tier sets the cluster default when no NetworkPolicy selects the pod. Order: Admin → NetworkPolicy → Baseline. Its rules take the actions `Accept`, `Deny` and `Pass`. It replaces the earlier AdminNetworkPolicy and BaselineAdminNetworkPolicy.

Why the others are wrong:

- **A firewall for the internet only** — it applies to any traffic its subjects send or receive, cluster-internal included; it is not an edge firewall.
- **It replaces RBAC for network traffic** — RBAC controls access to the Kubernetes API; ClusterNetworkPolicy controls packets between workloads — different planes, both still needed.
- **Nothing, it's just a NetworkPolicy rename** — the differences are structural: cluster-scoped, prioritised, with Deny and Pass actions the native API never had.
