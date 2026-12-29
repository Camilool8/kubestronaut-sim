**`kubectl explain deployment.spec.strategy`** is correct: `kubectl explain` prints the documentation of a resource kind or of one of its fields, with the type and the description of each. The path follows the structure of the manifest. The text comes from the API server, so it matches the version of your cluster, and it includes custom resources whose definition has a schema.

Why the others are wrong:

- **`kubectl describe deployment | grep Strategy`** — it shows the strategy that existing Deployments use now. It does not say which other values and fields are possible.
- **`kubectl api-resources --api-group=apps`** — it lists the kinds of the `apps` group, with their short names and API versions. It does not go into their fields.
- **`kubectl get deployment -o jsonpath='{..strategy}'`** — it prints the values that existing objects have now. Nothing explains what a field means or which others there are.
