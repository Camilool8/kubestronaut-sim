**A Node** is correct: a Node stands for a machine of the cluster, and Pods from every namespace can run on it. It is a cluster-scoped object, like a PersistentVolume, a StorageClass, a ClusterRole or a Namespace itself. `kubectl api-resources --namespaced=false` lists all the kinds of this type.

Why the others are wrong:

- **A Secret** — a Secret belongs to a namespace, and only Pods in that namespace can mount it.
- **A Service** — a Service belongs to a namespace. That is why its full DNS name contains one: `api.payments.svc.cluster.local`.
- **A ServiceAccount** — a ServiceAccount belongs to a namespace, and each new namespace gets one with the name `default`.
