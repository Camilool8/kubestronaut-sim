#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
STATE_DIR=${SIM_KIAC_DIR:-"${ROOT}/.sim-kiac"}
SHARED_DIR="${STATE_DIR}/shared"
VOL_DIR="${STATE_DIR}/volumes"
LOG_DIR="${STATE_DIR}/logs"
BRIDGE_PID_FILE="${STATE_DIR}/bridge.pid"

SERVICES=(k8s-env registry docs-proxy desktop instance-1 instance-2 conductor facilitator)

ensure_dirs() {
  mkdir -p \
    "${SHARED_DIR}/ssh" \
    "${SHARED_DIR}/exam" \
    "${SHARED_DIR}/helm-repo" \
    "${VOL_DIR}/session" \
    "${VOL_DIR}/state" \
    "${LOG_DIR}"
}

ensure_volumes() {
  local v
  for v in sim-course-1 sim-course-2 sim-containers-1 sim-containers-2 sim-registry; do
    if ! container volume inspect "$v" >/dev/null 2>&1; then
      container volume create "$v" >/dev/null
    fi
  done
}

ensure_system_running() {
  if ! container system status >/dev/null 2>&1; then
    echo "Starting apple/container system service..."
    container system start
  fi
}

container_exists() {
  container inspect "$1" >/dev/null 2>&1
}

container_running() {
  local status
  status=$(container inspect "$1" 2>/dev/null | python3 -c '
import json, sys
def find_state(obj):
    if isinstance(obj, dict):
        for k in ("state", "status"):
            if k in obj and isinstance(obj[k], str):
                return obj[k]
        for v in obj.values():
            r = find_state(v)
            if r:
                return r
    elif isinstance(obj, list):
        for item in obj:
            r = find_state(item)
            if r:
                return r
    return ""
try:
    data = json.load(sys.stdin)
except Exception:
    data = {}
print(find_state(data).lower())
' 2>/dev/null || true)
  [ "$status" = "running" ]
}

container_ip() {
  container inspect "$1" 2>/dev/null | python3 -c '
import json, sys
def find_ip(obj):
    if isinstance(obj, dict):
        v = obj.get("ipv4Address")
        if isinstance(v, str) and v:
            return v.split("/", 1)[0]
        for val in obj.values():
            r = find_ip(val)
            if r:
                return r
    elif isinstance(obj, list):
        for item in obj:
            r = find_ip(item)
            if r:
                return r
    return ""
try:
    data = json.load(sys.stdin)
except Exception:
    data = {}
print(find_ip(data))
' 2>/dev/null || true
}

build_images() {
  local force=${1:-0}
  local helper_ctx="${STATE_DIR}/build-helper"
  rm -rf "$helper_ctx"
  mkdir -p "$helper_ctx"
  cp "${ROOT}/images/kiac-helper/Dockerfile" \
     "${ROOT}/images/kiac-helper/dns.py" \
     "${ROOT}/images/kiac-helper/shim.py" \
     "${ROOT}/images/kiac-helper/start.sh" \
     "${ROOT}/images/k8s-env/preload.txt" \
     "${ROOT}/images/k8s-env/phase.sh" \
     "$helper_ctx/"

  local specs=(
    "sim-kiac-helper:${helper_ctx}/Dockerfile:${helper_ctx}"
    "sim-instance:${ROOT}/images/instance/Dockerfile:${ROOT}/images/instance"
    "sim-docs-proxy:${ROOT}/proxy/Dockerfile:${ROOT}/proxy"
    "sim-desktop:${ROOT}/images/desktop/Dockerfile:${ROOT}/images/desktop"
    "sim-conductor:${ROOT}/conductor/Dockerfile:${ROOT}/conductor"
    "sim-facilitator:${ROOT}/facilitator/Dockerfile:${ROOT}"
  )
  for spec in "${specs[@]}"; do
    IFS=: read -r tag df ctx <<<"$spec"
    if [ "$force" = "1" ] || ! container image inspect "$tag" >/dev/null 2>&1; then
      echo "Building ${tag}..."
      container build -t "$tag" -f "${df}" "${ctx}"
    fi
  done
  if ! container image inspect registry:2 >/dev/null 2>&1; then
    echo "Pulling registry:2..."
    container image pull registry:2
  fi
}

start_bridge() {
  stop_bridge
  rm -f "${SHARED_DIR}/bridge-url" "${STATE_DIR}/bridge-port"
  SIM_KIAC_DIR="$STATE_DIR" SIM_BIND="${SIM_BIND:-127.0.0.1}" nohup python3 "${ROOT}/scripts/kiac-bridge.py" \
    >"${LOG_DIR}/bridge.log" 2>&1 </dev/null &
  local deadline=$((SECONDS + 20))
  until [ -s "${SHARED_DIR}/bridge-url" ] && [ -s "${SHARED_DIR}/bridge-token" ]; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "kiac-bridge failed to start; see ${LOG_DIR}/bridge.log" >&2
      exit 1
    fi
    sleep 0.5
  done
}

stop_bridge() {
  local pids=""
  if [ -f "$BRIDGE_PID_FILE" ]; then
    local pid
    pid=$(cat "$BRIDGE_PID_FILE" 2>/dev/null || true)
    if [ -n "$pid" ]; then
      pids="$pid"
    fi
  fi
  local extra
  extra=$(pgrep -f "${ROOT}/scripts/kiac-bridge.py" 2>/dev/null || true)
  for pid in $pids $extra; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      for _ in $(seq 1 20); do
        kill -0 "$pid" 2>/dev/null || break
        sleep 0.2
      done
    fi
  done
  rm -f "$BRIDGE_PID_FILE"
}

refresh_hosts() {
  local tok url
  if [ -s "${SHARED_DIR}/bridge-token" ] && [ -s "${SHARED_DIR}/bridge-url" ]; then
    tok=$(cat "${SHARED_DIR}/bridge-token")
    url=$(cat "${SHARED_DIR}/bridge-url")
    curl -fsS -X POST -H "Authorization: Bearer ${tok}" -H "Content-Type: application/json" \
      -d '{"op":"refresh_hosts"}' "${url}/v1/kiac" >/dev/null 2>&1 || true
  fi
}

run_service() {
  local svc=$1
  local cname="sim-${svc}"
  local dns_ip=${2:-}
  local bind_ip=${SIM_BIND:-127.0.0.1}
  local bank_val=${BANK:-}
  local dur_val=${SESSION_DURATION_OVERRIDE:-}

  if container_running "$cname"; then
    return 0
  fi
  if container_exists "$cname"; then
    container rm "$cname" >/dev/null 2>&1 || true
  fi

  local dns_args=()
  if [ -n "$dns_ip" ]; then
    dns_args=(--dns "$dns_ip")
  fi

  case "$svc" in
    k8s-env)
      container run -d --name "$cname" --cpus 1 --memory 512M \
        -e "BANK=${bank_val}" \
        -v "${SHARED_DIR}:/shared" \
        -v "${ROOT}/banks:/banks" \
        sim-kiac-helper >/dev/null
      ;;
    registry)
      container run -d --name "$cname" --cpus 1 --memory 512M \
        ${dns_args[@]+"${dns_args[@]}"} \
        -e REGISTRY_STORAGE_DELETE_ENABLED=true \
        -v "sim-registry:/var/lib/registry" \
        registry:2 >/dev/null
      ;;
    docs-proxy)
      container run -d --name "$cname" --cpus 1 --memory 256M \
        ${dns_args[@]+"${dns_args[@]}"} \
        -e "BANK=${bank_val}" \
        -v "${ROOT}/banks:/banks" \
        -v "${SHARED_DIR}:/shared" \
        sim-docs-proxy >/dev/null
      ;;
    desktop)
      container run -d --name "$cname" --cpus 2 --memory 2G \
        ${dns_args[@]+"${dns_args[@]}"} \
        --cap-add CAP_NET_ADMIN \
        -e SIM_BLOCK_DIRECT_EGRESS=1 \
        -v "${SHARED_DIR}:/shared" \
        sim-desktop >/dev/null
      ;;
    instance-1)
      container run -d --name "$cname" --cpus 2 --memory 2G \
        ${dns_args[@]+"${dns_args[@]}"} \
        --cap-add ALL \
        -e "BANK=${bank_val}" \
        -e "SIM_RUNTIME=kiac" \
        -e "SIM_HOSTNAME=instance-1" \
        -v "${SHARED_DIR}:/shared" \
        -v "${ROOT}/banks:/banks" \
        -v "${ROOT}/tests:/tests" \
        -v "sim-course-1:/opt/course" \
        -v "sim-containers-1:/var/lib/containers" \
        sim-instance >/dev/null
      ;;
    instance-2)
      container run -d --name "$cname" --cpus 2 --memory 2G \
        ${dns_args[@]+"${dns_args[@]}"} \
        --cap-add ALL \
        -e "BANK=${bank_val}" \
        -e "SIM_RUNTIME=kiac" \
        -e "SIM_HOSTNAME=instance-2" \
        -v "${SHARED_DIR}:/shared" \
        -v "${ROOT}/banks:/banks" \
        -v "${ROOT}/tests:/tests" \
        -v "sim-course-2:/opt/course" \
        -v "sim-containers-2:/var/lib/containers" \
        sim-instance >/dev/null
      ;;
    conductor)
      container run -d --name "$cname" --cpus 1 --memory 256M \
        ${dns_args[@]+"${dns_args[@]}"} \
        -e ENGINE=kiac \
        -e BRIDGE_URL_FILE=/shared/bridge-url \
        -e BRIDGE_TOKEN_FILE=/shared/bridge-token \
        -e FACILITATOR_URL=http://facilitator:8080 \
        -v "${ROOT}/banks:/banks" \
        -v "${SHARED_DIR}:/shared" \
        sim-conductor >/dev/null
      ;;
    facilitator)
      container run -d --name "$cname" --cpus 1 --memory 512M \
        ${dns_args[@]+"${dns_args[@]}"} \
        -e "BANK=${bank_val}" \
        -e "SESSION_DURATION_OVERRIDE=${dur_val}" \
        -v "${ROOT}/banks:/banks" \
        -v "${SHARED_DIR}:/shared" \
        -v "${VOL_DIR}/session:/session" \
        -v "${VOL_DIR}/state:/state" \
        sim-facilitator >/dev/null
      ;;
    *)
      echo "unknown service: ${svc}" >&2
      exit 1
      ;;
  esac
}

cmd_up() {
  ensure_dirs
  ensure_system_running
  ensure_volumes
  build_images 0
  start_bridge

  run_service k8s-env ""
  local dns_ip=""
  for _ in $(seq 1 30); do
    dns_ip=$(container_ip sim-k8s-env)
    [ -n "$dns_ip" ] && break
    sleep 0.5
  done
  [ -n "$dns_ip" ] || { echo "sim-k8s-env did not receive an IPv4 address" >&2; exit 1; }
  refresh_hosts
  for _ in $(seq 1 30); do
    [ -f "${SHARED_DIR}/helm-repo/index.yaml" ] && break
    sleep 1
  done

  # Remove stale kubeconfig before background bootstrap so instance-1/2 wait for the current cluster IP.
  if [ -s "${SHARED_DIR}/bank" ] || [ -n "${BANK:-}" ]; then
    rm -f "${SHARED_DIR}/kubeconfig"
    SIM_KIAC_DIR="$STATE_DIR" nohup bash "${ROOT}/scripts/kiac-bootstrap.sh" \
      >"${LOG_DIR}/bootstrap.log" 2>&1 </dev/null &
  else
    SIM_KIAC_DIR="$STATE_DIR" bash "${ROOT}/scripts/kiac-bootstrap.sh" --idle
  fi

  for svc in registry docs-proxy desktop instance-1 instance-2 conductor facilitator; do
    run_service "$svc" "$dns_ip"
  done
  refresh_hosts
}

cmd_restart() {
  local svc=${1:?usage: kiac-stack.sh restart <service>}
  ensure_dirs
  ensure_system_running
  ensure_volumes
  local dns_ip
  dns_ip=$(container_ip sim-k8s-env)
  container stop "sim-${svc}" >/dev/null 2>&1 || true
  container rm "sim-${svc}" >/dev/null 2>&1 || true
  run_service "$svc" "$dns_ip"
  refresh_hosts
}

cmd_down() {
  for svc in facilitator conductor instance-2 instance-1 desktop docs-proxy registry k8s-env; do
    container stop "sim-${svc}" >/dev/null 2>&1 || true
  done
  stop_bridge
}

cmd_purge() {
  local all=0
  if [ "${1:-}" = "--all" ]; then
    all=1
  fi
  cmd_down
  for svc in "${SERVICES[@]}"; do
    container rm "sim-${svc}" >/dev/null 2>&1 || true
  done
  for c in $(kiac get clusters -o json 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    data = []
for item in data if isinstance(data, list) else []:
    n = item.get("name") if isinstance(item, dict) else item
    if n and (n == "sim" or n.startswith("aux-")):
        print(n)
' 2>/dev/null || true); do
    kiac delete cluster --name "$c" >/dev/null 2>&1 || true
  done

  for v in sim-course-1 sim-course-2 sim-containers-1 sim-containers-2 sim-registry; do
    container volume rm "$v" >/dev/null 2>&1 || true
  done

  if [ "$all" = "1" ]; then
    rm -rf "${STATE_DIR}"
    echo "Purged, attempt history included."
  else
    local had_state=0
    [ -d "${VOL_DIR}/state" ] && [ -n "$(ls -A "${VOL_DIR}/state" 2>/dev/null || true)" ] && had_state=1
    rm -rf "${SHARED_DIR}" "${VOL_DIR}/session" \
      "${STATE_DIR}/bridge-port" "${STATE_DIR}/bridge.pid" "${LOG_DIR}"
    if [ "$had_state" = "1" ]; then
      echo "Purged. Attempt history was kept — remove it too with: ./sim purge --all"
    else
      echo "Purged. There was no attempt history to keep."
    fi
  fi
}

cmd_status() {
  printf '%-18s %-12s %s\n' "SERVICE" "STATUS" "IP"
  for svc in "${SERVICES[@]}"; do
    local cname="sim-${svc}" st="stopped" ip="-"
    if container_running "$cname"; then
      st="running"
      ip=$(container_ip "$cname")
      [ -n "$ip" ] || ip="-"
    elif container_exists "$cname"; then
      st="exited"
    fi
    printf '%-18s %-12s %s\n' "$cname" "$st" "$ip"
  done
  echo
  kiac get clusters 2>/dev/null || true
}

case "${1:-}" in
  up) cmd_up ;;
  down) cmd_down ;;
  restart) shift; cmd_restart "${1:-}" ;;
  purge) shift; cmd_purge "${1:-}" ;;
  status) cmd_status ;;
  build) ensure_system_running; build_images 1 ;;
  *) echo "usage: kiac-stack.sh {up|down|restart <svc>|purge [--all]|status|build}" >&2; exit 1 ;;
esac
