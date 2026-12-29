# Solution 27

## What to look at

The Pods first, then the history:

```bash
k -n carina get pod
k -n carina rollout history deploy/ledger
# REVISION  CHANGE-CAUSE
# 1         1.0: first release of the ledger
# 2         1.1: move to nginx 1.29
# 3         1.2: probe the new admin port
```

Three Pods are ready and a fourth is `Running` but never `Ready`. That
fourth Pod is revision 3. Its readiness probe asks port `8081`, where
nothing listens:

```bash
k -n carina rollout history deploy/ledger --revision=3
k -n carina rollout history deploy/ledger --revision=2
```

Revision 2 is the last one that worked. Revision 1 also worked, but it is
older and runs an older image.

## The commands

```bash
k -n carina rollout undo deploy/ledger --to-revision=2
k -n carina rollout status deploy/ledger

k -n carina create configmap ledger-config \
  --from-literal=LEDGER_MODE=double-entry \
  --from-literal=LEDGER_CURRENCY=DOP

pw=$(k -n carina get deploy ledger -o json \
  | jq -r '.spec.template.spec.containers[0].env[]
           | select(.name == "LEDGER_PASSWORD") | .value')
k -n carina create secret generic ledger-db --from-literal=password="$pw"

k -n carina edit deploy ledger
```

In the editor, make the container and the Pod spec read like this:

```yaml
    spec:
      containers:
        - name: app
          env:
            - name: LEDGER_MODE
              valueFrom:
                configMapKeyRef:
                  name: ledger-config
                  key: LEDGER_MODE
          volumeMounts:
            - name: db
              mountPath: /etc/ledger/db
              readOnly: true
      volumes:
        - name: db
          secret:
            secretName: ledger-db
```

Copy the password before you edit the Deployment. If you forgot, an older
revision still shows it: `k -n carina rollout history deploy/ledger
--revision=1`. `--from-literal` stores it as it is; `echo`
into a file would add a line break and make it a different password.

Delete the `value:` line under `LEDGER_MODE` and the whole
`LEDGER_PASSWORD` entry. An entry cannot have both `value` and
`valueFrom`.

## The reason

`rollout undo` copies an old template back into the Deployment. It does
not rewind the history: revision 2 disappears from the list and comes
back as revision 4. That is why the undo goes first. Made the other way
round, your edit would be a new revision on top of the broken one, and
the undo would throw your edit away.

A variable is read once, when the container starts, which is fine here
because editing the template starts new Pods anyway. A file from a Secret
is kept in memory on the node and does not show up in `describe` output,
in the environment of child processes or in the template, which is where
the password was.

## How to verify

```bash
k -n carina rollout status deploy/ledger
k -n carina exec deploy/ledger -- printenv LEDGER_MODE
k -n carina exec deploy/ledger -- cat /etc/ledger/db/password
k -n carina get deploy ledger -o json | jq .spec.template
```

The rollout finishes, the variable reads `double-entry`, the file holds
the password, and the template no longer contains it.
