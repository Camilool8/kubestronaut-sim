#!/usr/bin/env bash
# points: 2
# desc: the password is a read-only file from Secret ledger-db, and no plain text of it is left in the Pod template
# expected: none — the file is read from inside a running Pod, and a secret
#           volume and a projected volume are both correct templates.
set -uo pipefail
. /banks/_lib/checks.sh

hash=$(kubectl get ns carina \
  -o jsonpath='{.metadata.annotations.sim/ledger-password-sha256}' 2>/dev/null)
dep=$(kubectl -n carina get deploy ledger -o json 2>/dev/null) || dep=''
[ -n "$hash" ] || {
  echo "Namespace carina is not the one this question seeded"
  show_actual text "$(kubectl get ns carina 2>/dev/null)"
  show_why "The password is compared with a mark on the Namespace, which is lost when the Namespace is deleted and made again. Rebuild the environment to get the question back."
  exit 1
}

[ -n "$dep" ] || {
  echo "no Deployment named ledger in Namespace carina"
  show_why "There is no Deployment to read the password in."
  exit 1
}

# A Pod of the live template only: while a rollout hangs, the Pods of an older
# one are still ready and would answer for a template that is no longer there.
pod=$(
  uid=$(printf '%s' "$dep" | jq -r .metadata.uid)
  rev=$(printf '%s' "$dep" | jq -r '.metadata.annotations["deployment.kubernetes.io/revision"]')
  rs_hash=$(kubectl -n carina get rs -o json 2>/dev/null | jq -r --arg uid "$uid" --arg rev "$rev" '
    .items[]
    | select(any(.metadata.ownerReferences[]?; .uid == $uid)
             and .metadata.annotations["deployment.kubernetes.io/revision"] == $rev)
    | .metadata.labels["pod-template-hash"]')
  [ -n "$rs_hash" ] && kubectl -n carina get pod -l "pod-template-hash=$rs_hash" -o json 2>/dev/null | jq -r '
    [.items[]
     | select(.metadata.deletionTimestamp == null
              and any(.status.containerStatuses[]?; .name == "app" and .ready))
     | .metadata.name] | first // empty'
)

in_pod() { [ -n "$pod" ] && timeout 8 kubectl -n carina exec "$pod" -c app -- "$@" 2>/dev/null; }

file=/etc/ledger/db/password
is_password() { [ -n "$hash" ] && [ "$(sha256sum | cut -d' ' -f1)" = "$hash" ]; }

mounted=$(printf '%s' "$dep" | jq -r --arg file "$file" '
  .spec.template.spec as $s
  | [$s.volumes[]?
     | select(.secret.secretName == "ledger-db"
              or any(.projected.sources[]?; .secret.name == "ledger-db"))
     | .name] as $from
  | any($s.containers[] | select(.name == "app") | .volumeMounts[]?;
        (.name as $n | $from | index($n) != null)
        and ((.mountPath | rtrimstr("/")) as $m | $file == $m or ($file | startswith($m + "/"))))')
# Hashed as bytes, so that a line break at the end counts.
right=false
in_pod cat "$file" | is_password && right=true
# The options of the deepest mount that holds the file.
options=$(in_pod cat /proc/mounts | awk -v f="$file" '
  ($2 == f || index(f, $2 "/") == 1) && length($2) >= n { n = length($2); o = $4 }
  END { print o }')
# The password is 16 hexadecimal digits. Try every place in the template where it
# could start, so that text written right before or after it does not hide it.
plain=0
while read -r run; do
  for ((i = 0; i + 16 <= ${#run}; i++)); do
    printf '%s' "${run:i:16}" | is_password && plain=$((plain + 1))
  done
done <<< "$(printf '%s' "$dep" | jq -r '.spec.template | .. | strings' | grep -oE '[0-9a-f]{16,}')"

read_only() { case ",$options," in *,ro,*) return 0 ;; *) return 1 ;; esac; }
file_ok() { [ "$mounted" = true ] && [ "$right" = true ] && read_only; }
# Graded only once the Secret is mounted: deleting the variable and nothing
# else leaves the application with no password at all.
clean() { [ "$mounted" = true ] && [ "$plain" = 0 ]; }

crit 1 "a running Pod reads the password from a read-only file of ledger-db" \
  "$file: from Secret ledger-db=${mounted:-false}, holds exactly the password=$right, read only=$(read_only && echo true || echo false)" \
  "A volume of type secret turns each key into a file named after it, so mounting ledger-db at /etc/ledger/db gives the file the question names. If no ready Pod of the live template exists, there is nothing to read it from." \
  -- file_ok

crit 1 "no plain-text password is left in the Pod template" \
  "the Pod template still holds the password in plain text, or ledger-db is not mounted yet" \
  "Anyone who can read the Deployment can read a value written in its template. Once the file is in place, the variable that carried the password has to go, or point at the Secret." \
  -- clean

crit_all_passed || {
  show_actual json "$(printf '%s' "$dep" | jq '.spec.template.spec
    | {volumes, app: (.containers[] | select(.name == "app") | {env, volumeMounts})}')"
  show_why "$(crit_why)"
}
report "password is a read-only file and the template is clean"
