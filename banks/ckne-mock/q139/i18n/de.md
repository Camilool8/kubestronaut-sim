<!-- options-digest: 545e7f70342c -->

## Question

Beim Debugging funktioniert `kubectl port-forward svc/my-api 8080:80`, aber in Produktion scheitern Pods am selben Service. Warum validiert port-forward NICHT den echten Pfad?

## Options

- port-forward tunnelt via Apiserver zu EINEM Pod
- Produktion nutzt immer einen anderen Cluster und ein anderes Image
- port-forward nutzt UDP
- port-forward ist langsamer

## Solution

**port-forward tunnelt via Apiserver zu EINEM Pod** ist die richtige Antwort: Der Tunnel läuft über Apiserver/Kubelet zu einem einzelnen Pod, an kube-proxy, ClusterIP, DNS und NetworkPolicies vorbei. Er kann mit kaputtem DNS, blockierenden Policies und totem kube-proxy funktionieren. Den echten Pfad testet man aus einem Pod HERAUS.
