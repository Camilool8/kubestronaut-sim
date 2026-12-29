## Hint 1

A Deployment remembers the Pod templates it has had, and each one here
carries a note of why it was made. Read that history before you change
anything, and look inside a revision rather than trusting its number:

```bash
k -n carina rollout history deploy/ledger
```

The settings come second. Get back to a healthy rollout first, so that
what you edit afterwards is a template known to work.

## Hint 2

`rollout history --revision=N` prints one revision's template, and
`rollout undo --to-revision=N` brings it back.

For the settings, `k create configmap` and `k create secret generic` both
take `--from-literal`. In the template, the variable wants
`env[].valueFrom.configMapKeyRef`. The file wants a volume of type
`secret` plus a `volumeMounts` entry with `readOnly: true`. Then look at
what is still in `env` and should not be.
