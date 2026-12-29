## Hint 1

A claim only binds to a volume that can give it everything it asks for. Put the
two side by side: the size, the access mode and the class.

What happens to a volume after its claim is gone is a setting of the volume. The
claim has no say in it.

## Hint 2

```bash
kubectl get pv
kubectl -n indus describe pvc ledger-data
```

While a claim is not bound, its size and access mode cannot be changed. Delete it
and create it again under the same name. The Pod keeps waiting and takes the new one.

For the second part, look at the column `RECLAIM POLICY`.
