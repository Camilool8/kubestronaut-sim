#!/usr/bin/env bash
# points: 4
# desc: Namespace ara still enforces restricted, and the Pods of intake meet it
# expected: none — the API server judges the Pod here, and there is more than one
#           right place for most of these settings.
set -uo pipefail
. /banks/_lib/checks.sh

NS=ara

labels=$(kubectl get ns "$NS" -o json 2>/dev/null \
  | jq -c '[ .metadata.labels // {} | to_entries[] | select(.key | startswith("pod-security.kubernetes.io/")) ] | from_entries' 2>/dev/null)
pod=$(kubectl -n "$NS" get deploy intake -o json 2>/dev/null \
  | jq -c --arg ns "$NS" '{apiVersion: "v1", kind: "Pod",
      metadata: {name: "intake-admission", namespace: $ns, labels: .spec.template.metadata.labels},
      spec: .spec.template.spec}' 2>/dev/null)

# A dry run goes through admission like the real request and stores nothing. The
# Pods that run now would prove less: admission saw them once, under whatever
# labels the Namespace had at that moment.
answer=''
[ -n "$pod" ] && answer=$(printf '%s' "$pod" | kubectl create --dry-run=server --request-timeout=10s -f - 2>&1)

evidence() {
  show_actual text "$(printf 'Pod Security labels of Namespace %s: %s\n\nThe API server, asked for a Pod of intake:\n%s' \
    "$NS" "${labels:-none}" "${answer:-no answer}" | sed 's/), /),\n  /g; s/: allowPriv/:\n  allowPriv/')"
  show_why "$1"
}

[ "$(printf '%s' "$labels" | jq -r '."pod-security.kubernetes.io/enforce" // ""' 2>/dev/null)" = restricted ] || {
  echo "Namespace ${NS} does not enforce the restricted level any more"
  evidence "The task leaves the labels of the Namespace as they are. Taking the rule away lets any Pod in, and this one was put there on purpose."
  exit 1
}

# An older version of the level asks for less, so the dry run would say yes to a
# Pod that the rules of today refuse.
version=$(printf '%s' "$labels" | jq -r '."pod-security.kubernetes.io/enforce-version" // "latest"' 2>/dev/null)
[ "$version" = latest ] || {
  echo "Namespace ${NS} enforces the restricted level of ${version}, not the latest one"
  evidence "The label enforce-version picks the Kubernetes release whose rules count, and old releases ask for less. The task leaves the labels of the Namespace as they are, and there was no such label."
  exit 1
}

[ -n "$pod" ] || {
  echo "Deployment intake not found in Namespace ${NS}"
  show_why "The Pods are judged by the template of this Deployment. The task changes it and does not replace it under another name."
  exit 1
}

case "$answer" in
  *'violates PodSecurity'*|*'created (server dry run)'*) ;;
  *)
    echo "the API server did not say whether it accepts a Pod of intake"
    evidence "A Pod is made from the template of Deployment intake and sent to the API server as a dry run. The answer was neither yes nor a Pod Security refusal."
    exit 1
    ;;
esac

meets() { case "$answer" in *"$1"*) return 1 ;; esac; }

crit 1 "no container may gain more privileges" \
  "allowPrivilegeEscalation is not false in every container" \
  "allowPrivilegeEscalation: false goes in the securityContext of each container. The Pod's own securityContext does not have this field. The init container needs it too." \
  -- meets 'allowPrivilegeEscalation != false'

crit 1 "every container drops all capabilities" \
  "not every container drops ALL capabilities" \
  "capabilities.drop: [ALL] goes in the securityContext of each container, the init container included. The restricted level lets only NET_BIND_SERVICE be added back." \
  -- meets 'unrestricted capabilities'

crit 1 "root is ruled out" \
  "runAsNonRoot is not true for every container" \
  "runAsNonRoot: true can stand once in the securityContext of the Pod, or in each container. A user ID alone is not enough for the restricted level, which asks for this field." \
  -- meets 'runAsNonRoot != true'

crit 1 "a seccomp profile is set" \
  "seccompProfile is not set for every container" \
  "seccompProfile.type: RuntimeDefault can stand once in the securityContext of the Pod, or in each container. Localhost is accepted as well." \
  -- meets 'seccompProfile'

# Any other rule of the level, broken by something added on the way.
case "$answer" in
  *'created (server dry run)'*) ;;
  *) crit_all_passed && { echo "a Pod of intake is still refused"; evidence "Every setting asked for is there, and the Pod breaks another rule of the restricted level. The answer of the API server names it."; exit 1; } ;;
esac

crit_all_passed || evidence "$(crit_why)"
report "the Pods of intake meet the restricted level"
