#!/usr/bin/env bash
# points: 2
# desc: ConfigMap ledger-config and Secret ledger-db hold the given keys and values
# expected: none — the question states every key and value, and the message
#           names which of the two objects differs.
set -uo pipefail
. /banks/_lib/checks.sh

cm=$(kubectl -n carina get configmap ledger-config -o json 2>/dev/null) || cm=''
data=$(printf '%s' "$cm" | jq -cS '.data // {}' 2>/dev/null)
secret=$(kubectl -n carina get secret ledger-db -o json 2>/dev/null) || secret=''

cm_ok() {
  printf '%s' "$data" \
    | jq -e '.LEDGER_MODE == "double-entry" and .LEDGER_CURRENCY == "DOP"' >/dev/null 2>&1
}

hash=$(kubectl get ns carina \
  -o jsonpath='{.metadata.annotations.sim/ledger-password-sha256}' 2>/dev/null)

# Hashed as bytes: $(...) would drop a newline at the end, and a password with
# one is a different password.
pw_ok() {
  [ -n "$hash" ] && [ "$(printf '%s' "$secret" | jq -j '.data.password // "" | @base64d' 2>/dev/null \
    | sha256sum | cut -d' ' -f1)" = "$hash" ]
}

crit 1 "ConfigMap ledger-config holds both keys" \
  "ledger-config data is '${data:-<no ConfigMap>}', want LEDGER_MODE=double-entry and LEDGER_CURRENCY=DOP" \
  "Each --from-literal=KEY=VALUE becomes one key under .data. The keys are case sensitive, and a file loaded with --from-file becomes a single key named after the file." \
  -- cm_ok

crit 1 "Secret ledger-db holds the password" \
  "Secret ledger-db has no key 'password' with exactly the password ledger carried" \
  "A Secret made with --from-literal is encoded for you. A value written by hand under .data must already be base64, and echo without -n adds a newline to what gets encoded." \
  -- pw_ok

crit_all_passed || {
  show_actual text "$(kubectl -n carina get configmap,secret 2>/dev/null
    printf '\nledger-config data: %s\n' "${data:-<none>}")"
  show_why "$(crit_why)"
}
report "both objects hold what was asked"
