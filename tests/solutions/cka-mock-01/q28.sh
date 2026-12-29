#!/usr/bin/env bash
set -euo pipefail

kubectl -n eridanus logs deploy/settlement -c gateway --previous \
  | grep -o 'GW-[0-9A-F]*' > /opt/course/28/error-code
kubectl -n eridanus logs deploy/settlement -c audit \
  | grep -w DENIED > /opt/course/28/denied.log
