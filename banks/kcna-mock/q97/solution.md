**Average CPU utilization across the target's Pods** and **Average memory utilization across the target's Pods** are both correct, along with **a custom or external metric, such as requests per second**: an HPA is configured with one or more metric sources — the `resource` metrics (CPU and memory), which come from metrics-server once it is installed, and, when the cluster has the custom/external metrics APIs installed, application- or infrastructure-specific metrics like queue depth or request rate. Whichever metrics are configured, the HPA periodically compares the current value against a target and adjusts replica count to converge on it.

Why the other option is wrong:

- **The number of times the target's containers have restarted** — an HPA never scales based on how many times a Pod's containers have restarted; restart count is a health/reliability signal the kubelet and monitoring tooling track, not a load signal the autoscaler acts on.
