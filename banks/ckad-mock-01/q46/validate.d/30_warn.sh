#!/usr/bin/env bash
# points: 2
# desc: Namespace ara-legacy warns about Pods below baseline and refuses none
# expected: none — the answer of the API server to a test Pod, taken at grade time.
set -uo pipefail
. /banks/_lib/checks.sh

NS=ara-legacy

labels=$(kubectl get ns "$NS" -o json 2>/dev/null \
  | jq -c '[ .metadata.labels // {} | to_entries[] | select(.key | startswith("pod-security.kubernetes.io/")) ] | from_entries' 2>/dev/null)

# A Pod that baseline objects to, sent as a dry run: nothing is stored.
answer=$(kubectl create --dry-run=server --request-timeout=10s -f - 2>&1 <<YAML
apiVersion: v1
kind: Pod
metadata: {name: baseline-test, namespace: ${NS}}
spec:
  hostPID: true
  containers:
    - {name: test, image: "busybox:1.37"}
YAML
)

evidence() {
  show_actual text "$(printf 'Pod Security labels of Namespace %s: %s\n\nThe API server, asked for a Pod with hostPID:\n%s' \
    "$NS" "${labels:-none}" "${answer:-no answer}")"
  show_why "$1"
}

case "$answer" in
  *'created (server dry run)'*) ;;
  *'violates PodSecurity'*)
    echo "a Pod below baseline is not let into ${NS}"
    evidence "Only the enforce label refuses Pods. The old workload of this Namespace has to be let in, so the level belongs in another mode."
    exit 1
    ;;
  *)
    echo "the API server did not say whether it accepts a Pod in ${NS}"
    evidence "A Pod is sent to the API server as a dry run. The answer was neither yes nor a Pod Security refusal, so nothing about the labels can be judged. A Namespace that was deleted ends here too."
    exit 1
    ;;
esac

warns() { case "$answer" in *'would violate PodSecurity "baseline:'*) return 0 ;; esac; return 1; }

crit 2 "the API server warns at the baseline level" \
  "creating a Pod below baseline in ${NS} gives no baseline warning" \
  "Pod Security has one label per mode, and the warn label is the one that shows a message to the person who sends the Pod. audit writes to the audit log, where that person does not see it. The value of the label is the level." \
  -- warns

crit_all_passed || evidence "$(crit_why)"
report "${NS} warns and lets Pods in"
