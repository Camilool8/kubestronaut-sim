Deployment `intake` in Namespace `ara` asks for `2` replicas and has no Pods at
all. Nobody changed the Deployment. Last night the platform team made the rules
of the Namespace stricter. Later the old Pods were removed, and no new ones came.

1. Find out why no Pod is created, and change the Deployment until both replicas
   are `Ready`. Everything in its Pods has to run as user ID `10001`.
   - Leave the labels of Namespace `ara` as they are.
   - Leave the names, images and commands of the containers as they are.
2. Namespace `ara-legacy` runs an old workload that cannot follow such rules yet.
   Its Pods still have to be let in. Set the Namespace up so that the API server
   **warns** anyone who creates a Pod there that does not meet the `baseline` Pod
   Security Standard, and refuses nothing.
