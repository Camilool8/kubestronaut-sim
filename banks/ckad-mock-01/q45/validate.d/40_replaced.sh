#!/usr/bin/env bash
# points: 1
# desc: the Deployment was replaced by the DaemonSet and deleted
# expected: none — the check grades whether an object is still there, which is
#           not a document the candidate wrote. The message names what it found.
set -uo pipefail
. /banks/_lib/checks.sh

running=$(kubectl -n musca get daemonset node-agent -o jsonpath='{.status.numberReady}' 2>/dev/null)
[ "${running:-0}" -gt 0 ] 2>/dev/null || {
  echo "no DaemonSet node-agent with a ready Pod, so nothing has replaced the Deployment"
  show_actual text "$(kubectl -n musca get all 2>&1)"
  show_why "Deleting the Deployment alone removes the agent. It counts as replaced once the new workload is running."
  exit 1
}

left=$(kubectl -n musca get deployment node-agent --ignore-not-found -o name 2>/dev/null) || {
  echo "could not ask the cluster whether the Deployment is gone"
  show_actual text "$(kubectl -n musca get all 2>&1)"
  show_why "The check could not read Deployments in musca."
  exit 1
}
[ -z "$left" ] || {
  echo "Deployment node-agent is still there"
  show_actual text "$(kubectl -n musca get deploy,daemonset,pod -o wide 2>&1)"
  show_why "While both exist, some nodes run two agents reading the same logs, and every line is collected twice."
  exit 1
}
echo "the Deployment is gone"
