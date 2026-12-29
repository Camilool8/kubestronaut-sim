Namespace `musca` runs a small log agent as the Deployment `node-agent`.
The agent reads the logs of the node it runs on, so every node needs one.
With `2` replicas it leaves the control-plane node without an agent, and
nothing keeps two replicas off the same node.

Replace it with the kind of workload made for this job, also named
`node-agent`, in Namespace `musca`:

1. It runs exactly one Pod on every node, the control plane included. A
   node that joins the cluster later gets one without anybody changing
   the workload.
2. Its Pods carry the labels `app=node-agent` and `tier=telemetry`, and
   its single container keeps the name `agent` and the image
   `busybox:1.37`.
3. The container has an environment variable `NODE_NAME` holding the
   name of the node its Pod runs on. The value comes from the Pod's own
   fields, not written by hand.
4. The node's directory `/var/log` appears in the container at
   `/host/log`, read only.
5. The Deployment `node-agent` is gone.

Every Pod must reach `Ready`.
