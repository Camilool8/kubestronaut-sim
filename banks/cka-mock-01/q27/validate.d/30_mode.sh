#!/usr/bin/env bash
# points: 2
# desc: a running app container gets LEDGER_MODE from ConfigMap ledger-config
# expected: none — the value is read from inside a running Pod, and env with
#           valueFrom and envFrom are both correct templates.
set -uo pipefail
. /banks/_lib/checks.sh

dep=$(kubectl -n carina get deploy ledger -o json 2>/dev/null) || dep=''
[ -n "$dep" ] || {
  echo "no Deployment named ledger in Namespace carina"
  show_why "There is no Deployment to read the setting in."
  exit 1
}

# A Pod of the live template only: while a rollout hangs, the Pods of an older
# one are still ready and would answer for a template that is no longer there.
pod=$(
  uid=$(printf '%s' "$dep" | jq -r .metadata.uid)
  rev=$(printf '%s' "$dep" | jq -r '.metadata.annotations["deployment.kubernetes.io/revision"]')
  hash=$(kubectl -n carina get rs -o json 2>/dev/null | jq -r --arg uid "$uid" --arg rev "$rev" '
    .items[]
    | select(any(.metadata.ownerReferences[]?; .uid == $uid)
             and .metadata.annotations["deployment.kubernetes.io/revision"] == $rev)
    | .metadata.labels["pod-template-hash"]')
  [ -n "$hash" ] && kubectl -n carina get pod -l "pod-template-hash=$hash" -o json 2>/dev/null | jq -r '
    [.items[]
     | select(.metadata.deletionTimestamp == null
              and any(.status.containerStatuses[]?; .name == "app" and .ready))
     | .metadata.name] | first // empty'
)

in_pod() { [ -n "$pod" ] && timeout 8 kubectl -n carina exec "$pod" -c app -- "$@" 2>/dev/null; }

# A literal or other entry in env wins over envFrom, so it is read first.
src=$(printf '%s' "$dep" | jq -r '
  .spec.template.spec.containers[] | select(.name == "app")
  | ([.env[]? | select(.name == "LEDGER_MODE")] | last) as $e
  | if $e != null then
      (if $e.valueFrom.configMapKeyRef.name == "ledger-config" then "ledger-config"
       elif $e.valueFrom != null then "another source" else "a value written in the template" end)
    elif any(.envFrom[]?; .configMapRef.name == "ledger-config") then "ledger-config"
    else "nothing" end')
value=$(in_pod printenv LEDGER_MODE)

from_configmap() { [ "$src" = ledger-config ] && [ "$value" = double-entry ]; }

crit 2 "LEDGER_MODE in a running Pod comes from ledger-config" \
  "LEDGER_MODE is taken from ${src:-nothing} and reads '${value:-<no ready Pod of the live template, or unset>}', want double-entry from ledger-config" \
  "env[].valueFrom.configMapKeyRef takes one key and names the variable itself. envFrom turns every key into a variable of the same name. A 'value:' left in the template is not read from the ConfigMap, however equal the two look." \
  -- from_configmap

crit_all_passed || {
  show_actual json "$(printf '%s' "$dep" | jq '.spec.template.spec.containers[] | select(.name == "app") | {env, envFrom}')"
  show_why "$(crit_why)"
}
report "LEDGER_MODE comes from ledger-config"
