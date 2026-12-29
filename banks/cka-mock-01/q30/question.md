Users say the cluster got slow. The batch team runs Pods in more than one
Namespace, and all of them carry the label `tier=batch`. One of them uses far
more CPU than the others.

1. Find the Pod with the label `tier=batch` that uses the **most CPU**, in any
   Namespace. Write its name, and nothing else, to `/opt/course/30/cpu-pod.txt`.
2. Pod `inventory` in Namespace `circinus` has three containers. Find the one that
   uses the **most memory**. Write the name of the container, and nothing else,
   to `/opt/course/30/memory-container.txt`.

Do not change or delete anything in the cluster.
