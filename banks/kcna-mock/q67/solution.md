**None, because no Pod carries every label in the selector** is correct: a Service's `spec.selector` is an implicit AND across every key it lists. A Pod is only added to the Service's EndpointSlices (and therefore ever receives traffic) if it carries every one of those labels with matching values. Since not one running Pod has `tier: frontend`, the EndpointSlice exists but lists zero addresses, which is exactly why requests to the Service fail — there is nowhere for kube-proxy to route them. A Pod may carry other labels as well; the selector ignores those.

Why the others are wrong:

- **All the `app: web` Pods, because matching one selector label is enough** — Service selectors have no concept of an "optional" key; every listed label is mandatory for a Pod to be included.
- **All the `app: web` Pods, but only on port 8080 instead of port 80** — `targetPort` is where traffic is forwarded on the Pod, not a restriction on which Pods qualify; this scenario yields zero matching Pods regardless of port.
- **An error, because a selector cannot list more than one label** — Kubernetes selectors routinely combine several labels; there is no such restriction, and the manifest above is syntactically and semantically valid.
