# This library is sourced, never executed, so it has no shebang.
# shellcheck shell=bash
#
# Resolves logical node names from bank definitions (sim-control-plane,
# sim-worker, sim-worker2..4, aux-*-control-plane) to the active cluster's
# actual Kubernetes node names (unchanged on kind/Docker; kiac-sim-* / kiac-aux-*
# when running under kiac).

resolve_sim_node() {
  local logical=$1
  local kc=${2:-}
  local mapped=""

  if [ -f /shared/node-map ]; then
    mapped=$(awk -v k="$logical" '$1 == k { print $2; exit }' /shared/node-map 2>/dev/null || true)
    if [ -n "$mapped" ]; then
      printf '%s' "$mapped"
      return 0
    fi
  fi

  if command -v kubectl >/dev/null 2>&1; then
    if kubectl ${kc:+--kubeconfig "$kc"} get node "$logical" >/dev/null 2>&1; then
      printf '%s' "$logical"
      return 0
    fi
    case "$logical" in
      sim-control-plane) mapped="kiac-sim-control-plane" ;;
      sim-worker) mapped="kiac-sim-worker-1" ;;
      sim-worker2) mapped="kiac-sim-worker-2" ;;
      sim-worker3) mapped="kiac-sim-worker-3" ;;
      sim-worker4) mapped="kiac-sim-worker-4" ;;
      aux-*-control-plane) mapped="kiac-${logical}" ;;
    esac
    if [ -n "$mapped" ] && kubectl ${kc:+--kubeconfig "$kc"} get node "$mapped" >/dev/null 2>&1; then
      printf '%s' "$mapped"
      return 0
    fi
  fi

  if [ -f /shared/bridge-url ]; then
    case "$logical" in
      sim-control-plane) printf 'kiac-sim-control-plane'; return 0 ;;
      sim-worker) printf 'kiac-sim-worker-1'; return 0 ;;
      sim-worker2) printf 'kiac-sim-worker-2'; return 0 ;;
      sim-worker3) printf 'kiac-sim-worker-3'; return 0 ;;
      sim-worker4) printf 'kiac-sim-worker-4'; return 0 ;;
      aux-*-control-plane) printf 'kiac-%s' "$logical"; return 0 ;;
    esac
  fi

  printf '%s' "$logical"
}
