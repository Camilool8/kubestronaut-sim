#!/usr/bin/env bash
# points: 2
# desc: the kubelet of aux-join-worker starts at boot
# expected: none — one word from systemd, named in the message.
set -uo pipefail
. /banks/_lib/checks.sh

AUX=/home/candidate/.kube/aux-join
NODE=aux-join-worker

# Whether a service starts at boot is written on the machine and nowhere in the
# API. The login is by key, port and hostname, not by the alias in the
# candidate's own ssh config, and no host key is kept: this machine is built
# again on the same port whenever the question is seeded.
REMOTE='
joined=false; [ -s /etc/kubernetes/kubelet.conf ] && joined=true
printf "{\"joined\":%s,\"kubelet\":\"%s\"}\n" "$joined" "$(systemctl is-enabled kubelet 2>/dev/null)"
'
out=$(timeout 20 ssh -n -i /shared/ssh/id_ed25519 -p 2216 -o BatchMode=yes -o ConnectTimeout=5 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR root@k8s-env "$REMOTE" 2>/dev/null) # lint: allow-node-read

joined=$(printf '%s' "$out" | jq -r '.joined' 2>/dev/null)
state=$(printf '%s' "$out" | jq -r '.kubelet' 2>/dev/null)

evidence() {
  show_actual text "$(printf 'on %s\n  /etc/kubernetes/kubelet.conf exists: %s\n  systemctl is-enabled kubelet:        %s' \
    "$NODE" "${joined:-no answer}" "${state:-no answer}")"
  show_why "$1"
}

[ -n "$joined" ] || {
  echo "${NODE} did not answer, so its services could not be read"
  evidence "The login to the machine got no answer. It comes up together with its cluster: if 'kubectl --kubeconfig ~/.kube/aux-join get nodes' fails too, the cluster is down or was deleted."
  exit 1
}

# An enabled kubelet brings back a node only if the machine is one, under the
# name the task asks for.
registered=$(kubectl --kubeconfig "$AUX" --request-timeout=5s get node "$NODE" -o name 2>/dev/null)
[ "$joined" = true ] && [ -n "$registered" ] || {
  echo "${NODE} is not a node of aux-join, so there is no node to come back"
  evidence "kubeadm join writes the credentials of the kubelet to /etc/kubernetes/kubelet.conf, and the kubelet then registers the machine as a node under its own name. One of the two is missing: the pane shows the file, and 'kubectl --kubeconfig ~/.kube/aux-join get nodes' shows the names."
  exit 1
}

crit 2 "the kubelet is enabled" \
  "kubelet is '${state:-unknown}' on ${NODE}, want 'enabled'" \
  "Starting and enabling are two different things in systemd. kubeadm join starts the kubelet, which is why the node works now. Only an enabled service is started again at boot, and kubeadm says so in a warning: kubelet service is not enabled." \
  -- [ "$state" = enabled ]

crit_all_passed || evidence "$(crit_why)"
report "the kubelet starts at boot"
