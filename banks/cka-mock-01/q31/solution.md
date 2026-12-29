# Solution 31

## Put the claim next to the volumes

```bash
kubectl get pv
# NAME           CAPACITY   ACCESS MODES   RECLAIM POLICY   STATUS      CLAIM   STORAGECLASS
# indus-disk-a   1Gi        RWO            Delete           Available           indus-disk
# indus-disk-b   5Gi        RWO            Delete           Available           indus-disk

kubectl -n indus get pvc ledger-data \
  -o jsonpath='{.spec.resources.requests.storage} {.spec.accessModes}{"\n"}'
# 10Gi ["ReadWriteMany"]
```

A claim binds to a volume that gives it **everything** it asks for:

| | The claim asks | The volumes have |
|---|---|---|
| Class | `indus-disk` | `indus-disk` |
| Size | `10Gi` | `1Gi` and `5Gi` |
| Access mode | `ReadWriteMany` | `ReadWriteOnce` |

The class fits. The size and the access mode do not, and each of them alone is
enough to keep the claim `Pending`. No provisioner stands behind this class, so
nobody makes a volume that would fit.

## Create the claim again

While a claim is not bound, its size and access mode cannot be changed. The API
server refuses the edit. So the claim has to be replaced.

```bash
kubectl -n indus delete pvc ledger-data
```

The claim goes at once, because the Pod was never placed on a node. With a Pod
that already runs, the claim would stay in `Terminating` until that Pod is gone.

```bash
kubectl apply -f - <<YAML
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ledger-data
  namespace: indus
spec:
  storageClassName: indus-disk
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 2Gi
YAML

kubectl -n indus get pvc ledger-data
# STATUS   VOLUME         CAPACITY   ACCESS MODES
# Bound    indus-disk-b   5Gi        RWO
```

`indus-disk-a` is too small, so only `indus-disk-b` is left. The claim gets the
**whole** volume, `5Gi`, although it asked for `2Gi`. A volume is never shared
between two claims.

`ReadWriteOnce` means that one **node** can mount the volume for writing. That is
enough for a single Pod.

## Keep the data

```bash
kubectl patch pv indus-disk-b -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}'
```

The **reclaim policy** says what happens to a volume when its claim is deleted.
`Delete` tells the cluster to remove the volume and the storage behind it.
`Retain` keeps both, and an administrator decides later. The field is on the
volume, and it can be changed while the volume is in use.

These two volumes are plain directories on a node, and nothing in this cluster can
remove such a directory. With `Delete`, the volume would end up as `Failed`. With
`Retain`, it ends up as `Released`. In both cases no other claim gets it until
someone clears its `claimRef`.

## Look at the Pod

```bash
kubectl -n indus get pod
```

There is nothing to restart. The Pod was waiting for a claim with this name, and
the scheduler places it as soon as the new one is bound.

## What does not work

- **Making the volume larger on paper.** The API server accepts `10Gi` on
  `indus-disk-b`, and the claim may even bind. The disk behind it stays the same.
- **Leaving out the class.** The claim then gets the default class, `standard`,
  which makes a new volume of its own.
