## Hint 1

A replica count says how many Pods you want. It says nothing about where
they go. One workload resource has no replica count at all: its
controller looks at the list of nodes and keeps a Pod on each.

A node can also refuse ordinary Pods. Look at what the control-plane node
carries that the other node does not.

## Hint 2

`kubectl create` has no subcommand for this resource. A Deployment
manifest from `--dry-run=client -o yaml` is close: change `kind`, then
remove the fields that only a Deployment has.

`kubectl describe node` lists taints. A Pod needs a matching entry under
`tolerations` to be placed there.

A variable can take its value from a field of its own Pod through
`valueFrom.fieldRef`. A directory of the node comes in as a `hostPath`
volume, and the mount has its own switch for read only.
