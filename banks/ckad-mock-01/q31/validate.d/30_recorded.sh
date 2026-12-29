#!/usr/bin/env bash
# points: 2
# desc: the ReplicaSet count taken while paused was recorded as 1
# expected: replicasets-while-paused.txt text
set -uo pipefail
. /banks/_lib/checks.sh

snapshot() {
  cat /opt/course/31/replicasets-while-paused 2>/dev/null
}

evidence() {
  show_pair text replicasets-while-paused.txt
  show_why "$1"
}

# The count is taken after the image was changed, so on the old image it was not.
img=$(kubectl -n pyxis get deploy feed-api \
  -o jsonpath='{.spec.template.spec.containers[?(@.name=="api")].image}' 2>/dev/null)
[ "$img" = "nginx:1.29-alpine" ] || {
  echo "feed-api still has image '$img', so the count while the change was staged cannot have been taken"
  show_actual text "$(kubectl -n pyxis get deploy feed-api -o wide 2>/dev/null)"
  show_why "Step 3 counts the ReplicaSets while nginx:1.29-alpine is staged and the rollout is paused. The Pod template does not carry that image, so there has been no such moment yet and the number in the file is a guess."
  exit 1
}

got=$(file_text /opt/course/31/replicasets-while-paused)

[ "$got" = "1" ] && echo "the paused ReplicaSet count was recorded" || {
  echo "/opt/course/31/replicasets-while-paused contains '$got', want '1'"
  evidence "This number is the evidence that pausing did anything, and it can only be read in the window the question describes: after the image was changed and before the rollout was resumed. There is one ReplicaSet then, because the new Pod template was stored and no controller acted on it. Two means the image was changed before the pause — the rollout had already started and there was nothing left to hold back. An empty file means the count was never taken; resuming first destroys the answer, since the second ReplicaSet exists from that moment on."
  exit 1
}
