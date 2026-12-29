**A Secret is for sensitive data, while a ConfigMap is for non-sensitive data** is correct: both objects share the same basic shape — key/value data a Pod can consume as environment variables or mounted files — but Secrets exist as a distinct type specifically so tooling, RBAC policy, and cluster add-ons (like at-rest encryption providers) can treat sensitive values differently from ordinary configuration.

Why the others are wrong:

- **A ConfigMap can only be used as env variables, while a Secret only as a file** — both object types support being consumed either way (environment variables or a mounted volume); the choice is up to the Pod spec, not a restriction of the object type itself.
- **A Secret is cluster-scoped, while a ConfigMap is limited to one Namespace** — both ConfigMaps and Secrets are Namespace-scoped objects; neither exists at the cluster level.
- **A ConfigMap needs a running Pod to be created, while a Secret does not** — both are ordinary API objects that can be created independently of any Pod, at any time, exactly the same way.
