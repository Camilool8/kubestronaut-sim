#!/usr/bin/env bash
set -euo pipefail

kubectl top pod -A -l tier=batch --sort-by=cpu --no-headers \
  | awk 'NR == 1 {print $2}' > /opt/course/30/cpu-pod.txt
kubectl -n circinus top pod inventory --containers --no-headers \
  | sort -k4 -h | awk 'END {print $2}' > /opt/course/30/memory-container.txt
