**The smallest deployable unit: one or more containers sharing network and storage** is correct: a Pod is the atomic unit Kubernetes schedules and runs. The containers inside a Pod share the same network namespace (one IP address, communicating over localhost) and can share volumes, which is what makes tightly coupled multi-container patterns like sidecars possible.

Why the others are wrong:

- **A physical or virtual machine that runs the containers assigned to it by the control plane** — that describes a node. A node hosts many Pods; a Pod is the workload unit placed onto a node.
- **A lightweight virtual machine that isolates each of its containers with a separate kernel** — Pods are not virtual machines. Containers in a Pod share the host node's kernel; Pods provide grouping and shared namespaces, not hardware virtualization.
- **A controller that keeps a specified number of identical container replicas running** — that describes a ReplicaSet. A Pod is the object being managed, not the controller doing the managing.
