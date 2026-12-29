#!/usr/bin/env bash
# points: 3
# desc: claim ledger-data is bound to one of the prepared volumes and asks for at least 2Gi
# expected: claim.json json
set -uo pipefail
. /banks/_lib/checks.sh

NS=indus
SC=indus-disk

# Making the volumes fit the claim is the other way to get it bound, and the
# question rules it out.
vols=$(kubectl get pv "$SC-a" "$SC-b" -o json 2>/dev/null \
  | jq -r '[.items[] | "\(.metadata.name) \(.spec.capacity.storage) \(.spec.accessModes | join(",")) \(.spec.storageClassName) \(.spec.hostPath.path)"] | join("\n")' 2>/dev/null)
seeded="$SC-a 1Gi ReadWriteOnce $SC /mnt/$SC-a
$SC-b 5Gi ReadWriteOnce $SC /mnt/$SC-b"
[ "$vols" = "$seeded" ] || {
  echo "the two prepared volumes are not as the storage team left them"
  show_actual text "$(kubectl get pv 2>/dev/null)"
  show_why "The size and the access mode of a volume describe the disk behind it. Writing larger numbers there does not make the disk larger. The claim is what has to change. Seeding the question again brings both volumes back."
  exit 1
}

pvc=$(kubectl -n "$NS" get pvc ledger-data -o json 2>/dev/null)

snapshot() {
  jq -S '.spec | {storageClassName, accessModes, resources}' <<< "${pvc:-null}"
}

[ -n "$pvc" ] || {
  echo "no claim ledger-data in Namespace $NS"
  show_actual text "$(kubectl -n "$NS" get pvc 2>&1)"
  show_why "The Deployment looks for a claim with exactly this name. After deleting it, create it again under the same name."
  exit 1
}
phase=$(jq -r '.status.phase // "unknown"' <<< "$pvc")
vol=$(jq -r '.spec.volumeName // ""' <<< "$pvc")
size=$(jq -r '.spec.resources.requests.storage // ""' <<< "$pvc")
modes=$(jq -r '[.spec.accessModes[]?] | join(",")' <<< "$pvc")

bound() { [ "$phase" = Bound ] && case "$vol" in "$SC-a"|"$SC-b") true ;; *) false ;; esac; }
# The claim as it was seeded asks for enough as well, and has no volume.
enough() { local b; bound && b=$(numfmt --from=auto "$size" 2>/dev/null) && [ "$b" -ge 2147483648 ]; }

crit 2 "bound to a prepared volume" \
  "ledger-data is $phase${vol:+ and names volume $vol}" \
  "A claim binds to a volume that has its class, at least its size, and every access mode it asks for. ledger-data asks for $size and $modes. Compare that with kubectl get pv." \
  -- bound
crit 1 "has a volume and asks for at least 2Gi" \
  "ledger-data asks for ${size:-nothing}$(bound || echo ", and no prepared volume is bound to it")" \
  "The question sets the smallest size. A claim that asks for less can be given a volume that is too small." \
  -- enough

crit_all_passed || {
  show_pair json claim.json
  show_why "$(crit_why)"
}
report "ledger-data has a volume that fits"
