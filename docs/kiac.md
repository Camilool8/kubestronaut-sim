# Running with `kiac` (Apple Silicon)

`kubestronaut-sim` supports **`kiac`** (`Kubernetes in Apple Containers`) and **`apple/container`** on Apple Silicon Macs as an alternative to Docker Desktop + `kind`.

## Prerequisites

- Apple Silicon Mac on macOS 26+ (per `kiac` / `apple/container` requirements)
- `kiac` (`v0.13.0+`) and `container` (`apple/container` CLI)
- `kubectl`
- `python3` and `curl`
- Memory: ~12 GB+ free for 2-node exams (`ckad-mock-01`), ~16 GB+ for 5-node CKA + aux clusters (`cka-mock-01`)
- Disk: ~25 GB free

No Docker Desktop, `kind`, `helm`, `yq`, `go`, or `node` installation is required on the host in `kiac` mode; all container images and supporting tools are built and run locally through `apple/container`, and all runtime state stays inside `.sim-kiac/` in this repository.

## Quickstart

```bash
./sim doctor      # verifies kiac, apple/container, kubectl, python3, RAM, disk
./sim up          # starts supporting containers and waits in idle state
```

Then open <http://localhost:8080> and pick an exam (or run `./sim up ckad-mock-01` directly).

To force a specific runtime instead of auto-detection:

```bash
SIM_RUNTIME=kiac ./sim up
SIM_RUNTIME=docker ./sim up
```

`auto` (default) uses `docker` when Docker and Compose v2 are reachable, and automatically switches to `kiac` when `kiac` and `container` are available.

## Commands and state layout

All standard `./sim` commands work identically in `kiac` mode:

| Command | `kiac` mode behaviour |
|---|---|
| `./sim doctor` | Runs preflight checks for `kiac`, `apple/container`, `kubectl`, `python3`, `curl`, RAM, disk, and `.sim-kiac/` state |
| `./sim up [bank]` | Starts `apple/container` services (`sim-*`), starts the local host bridge, and creates/resumes the `sim` `kiac` cluster |
| `./sim down` | Stops `sim-*` containers and the local host bridge (clusters and volumes survive) |
| `./sim reset` | Drives `conductor` (`ENGINE=kiac`) to wipe instances, delete `sim` + `aux-*` `kiac` clusters, and recreate a fresh environment |
| `./sim purge` | Stops/removes `sim-*` containers, deletes `sim` + `aux-*` `kiac` clusters, and clears `.sim-kiac/` except `.sim-kiac/volumes/state` (attempt history) |
| `./sim purge --all` | Deletes everything including attempt history under `.sim-kiac/` |
| `./sim ssh [instance]` | Opens a `candidate` shell inside `sim-instance-1` (or `sim-instance-2`) |
| `./sim status` | Prints `sim-*` container states/IPs and `kiac get clusters` |
| `./sim grade` | Runs `facilitator` read-only grading against the live environment |

All `kiac`-mode runtime files live under `.sim-kiac/` (gitignored):

- `.sim-kiac/shared/` — shared `kubeconfig*`, `ssh/`, `boot.json`, `ready`, `hosts`, `ssh-forwards`, `node-map`, `bridge-url`, `bridge-token`, staged manifests/binaries in `.pkg/`
- `.sim-kiac/volumes/` — persistent directories for `course-1`, `course-2`, `containers-1`, `containers-2`, `registry`, `session`, and `state`
- `.sim-kiac/logs/` — `bridge.log` and `bootstrap.log`

## Node names and SSH aliases (CKA)

`kiac` creates Kubernetes nodes named `kiac-<cluster>-control-plane` and `kiac-<cluster>-worker-<N>` rather than `kind`'s `sim-control-plane` / `sim-worker`..`sim-worker4`.

- `/home/candidate/.ssh/config` inside `instance-1` and `instance-2` maps **all** names (`sim-control-plane`, `kiac-sim-control-plane`, `cka-worker1`..`4`, `sim-worker`..`sim-worker4`, `kiac-sim-worker-1`..`4`, and `cka-aux-*` / `aux-*-control-plane` / `kiac-aux-*-control-plane`) to their matching node VM SSH endpoints.
- Bank setup and validation scripts resolve logical node names through [banks/_lib/node-names.sh](../banks/_lib/node-names.sh) using `/shared/node-map` (with live `kubectl` fallback), so CKA exercises (`q05`, `q06`, `q07`, `q12`, `q13`, `q21`, `q23`, `q24`, `q26`) grade accurately on both `kind` and `kiac`.

---

## Technical architecture and change log

This section documents what was added or modified to support `kiac` and why each piece exists.

### 1. Launcher runtime dispatch ([sim](../sim), [.gitignore](../.gitignore), [.dockerignore](../.dockerignore))

- **Why**: `sim` previously assumed `docker` and `docker compose` for every lifecycle command (`up`, `down`, `purge`, `doctor`, `ssh`, `status`, `grade`) and rejected environments without Docker.
- **What changed**:
  - Added `detect_runtime()` supporting `SIM_RUNTIME=auto|docker|kiac` while preserving the exact subcommand set and usage string enforced by [tests/check-sim-parity.sh](../tests/check-sim-parity.sh).
  - Routed `kiac` mode lifecycle commands to [scripts/kiac-stack.sh](../scripts/kiac-stack.sh) and `container exec`.
  - Added `.sim-kiac/` to [.gitignore](../.gitignore) and `.sim-kiac` to [.dockerignore](../.dockerignore) so all local `kiac` state stays inside the repository folder without polluting git status or Docker/BuildKit image contexts.

### 2. Host-side bridge & `conductor` `kiac` engine ([scripts/kiac-bridge.py](../scripts/kiac-bridge.py), [conductor/internal/kiac/kiac.go](../conductor/internal/kiac/kiac.go), [conductor/cmd/conductor/main.go](../conductor/cmd/conductor/main.go), [conductor/internal/control/control.go](../conductor/internal/control/control.go))

- **Why**: Both `kiac` and `container` (`apple/container`) are macOS arm64 binaries communicating with macOS services via XPC rather than a Linux `/var/run/docker.sock`. Containerized `conductor` (`ENGINE=docker`) failed without a Docker socket, `ENGINE=ssh` disabled cluster resets (`CanRestart() == false`), and `apple/container` 1.7.x's `-p` port forwarder resets loopback TCP connections.
- **What changed**:
  - Added [scripts/kiac-bridge.py](../scripts/kiac-bridge.py): a stdlib Python 3 HTTP server bound on the host and authenticated via a per-run random bearer token (`.sim-kiac/shared/bridge-token`, `0600`) and private/loopback peer filtering. It exposes `/v1/containers/find`, streaming NDJSON `/v1/containers/<id>/exec` (with `Connection: close`), `/v1/containers/<id>/restart` (draining POST bodies), and `/v1/kiac` (`cluster_list`, `cluster_nodes`, `cluster_create`, `cluster_delete`, `cluster_kubeconfig`, `load_image`, `node_exec`, `node_inspect_running`, `node_start`, `refresh_hosts`).
  - Added bridge-managed host loopback TCP proxies (`8080 -> sim-facilitator:8080`, `8081 -> kiac-sim-control-plane:80`, `8443 -> kiac-sim-control-plane:443`, and `30080-30082 -> kiac-sim-control-plane:30080-30082`) with lazy target-IP refresh after resets.
  - Added `conductor/internal/kiac` ([kiac.go](../conductor/internal/kiac/kiac.go) and [kiac_test.go](../conductor/internal/kiac/kiac_test.go)) implementing `control.Engine` with `CanRestart() == true`.
  - Added `ENGINE=kiac` support in [conductor/cmd/conductor/main.go](../conductor/cmd/conductor/main.go) and configurable `BootstrapCmd` in [conductor/internal/control/control.go](../conductor/internal/control/control.go) so reset/bank-switch invokes [scripts/kiac-bootstrap.sh](../scripts/kiac-bootstrap.sh) via the bridge.

### 3. Lightweight `kiac-helper` container & networking ([images/kiac-helper/](../images/kiac-helper/Dockerfile), [scripts/kiac-stack.sh](../scripts/kiac-stack.sh))

- **Why**:
  - Replacing `docker:29-dind` + `kind` (`k8s-env`) eliminates nested DinD overhead, while preserving the simulator's contracts: `http://k8s-env:8879` Helm repo, `ssh -p 2214 root@k8s-env` in [q26/validate.d/10_snapshot.sh](../banks/cka-mock-01/q26/validate.d/10_snapshot.sh), and `setup.sh` execution with `yq`/`jq`/`kubectl`/`helm`/`openssl` against the cluster kubeconfig.
  - `apple/container` does not provide automatic container hostname DNS without `sudo container system dns create` (which would require a systemwide change), and only supports directory bind mounts (`virtiofs`), not single-file mounts.
- **What changed**:
  - Added `sim-kiac-helper` ([images/kiac-helper/Dockerfile](../images/kiac-helper/Dockerfile), [start.sh](../images/kiac-helper/start.sh)): sets `ENV KUBECONFIG=/shared/kubeconfig` and links `/root/.kube/config -> /shared/kubeconfig`, installs `openssl`, packages `/banks/_charts` and serves `:8879`, exports staged node binaries/manifests (`etcdctl`, `etcdutl`, `v1.37.1` `kubeadm`/`kubelet`/`kubectl`, `calico.yaml`, `ingress-nginx.yaml`, Gateway API manifests) to `/shared/.pkg/`, runs [dns.py](../images/kiac-helper/dns.py) on `:53` backed by `/shared/hosts` (passed via `--dns` to all other containers), runs `socat` forwarders for ports `2200-2204` and `2211-2214` from `/shared/ssh-forwards`, and provides `kind`/`docker` CLI shims ([shim.py](../images/kiac-helper/shim.py)) wired to the host bridge so [banks/_lib/aux-cluster.sh](../banks/_lib/aux-cluster.sh) and CKA `setup.sh` scripts work without modification.
  - Added [scripts/kiac-stack.sh](../scripts/kiac-stack.sh) to build images with `container build`, manage `sim-*` containers with directory mounts for shared config/banks/session/state and `container volume`s (`sim-course-1`, `sim-course-2`, `sim-containers-1`, `sim-containers-2`, `sim-registry`) where Linux ownership/`podman` storage are required, clear stale `/shared/kubeconfig` in `cmd_up` so `instance-1`/`2` always pick up the active cluster IP, and manage `kiac-bridge.py`.

### 4. `kiac` cluster bootstrap, node provisioning & instance/desktop adjustments ([scripts/kiac-bootstrap.sh](../scripts/kiac-bootstrap.sh), [scripts/kiac-aux-create.sh](../scripts/kiac-aux-create.sh), [scripts/kiac-node-provision.sh](../scripts/kiac-node-provision.sh), [images/instance/entrypoint.sh](../images/instance/entrypoint.sh), [images/desktop/Dockerfile](../images/desktop/Dockerfile), [images/desktop/entrypoint.sh](../images/desktop/entrypoint.sh))

- **Why**:
  - `kiac` needs `--cni none --kernel full` so Calico can enforce `NetworkPolicy`, and Calico must use UDP-encapsulated VXLAN (`CALICO_IPV4POOL_IPIP=Never`, `CALICO_IPV4POOL_VXLAN=Always`, keeping `calico_backend=bird` for BIRD health probes) because Apple's `vmnet` drops raw IP-in-IP (IP protocol 4) packets between VM nodes.
  - Cluster host ports (`8081`, `8443`, `30080-30082`) must go through `kiac-bridge.py` instead of `kiac create cluster -p ...` to avoid `apple/container` 1.7.x loopback resets.
  - `local-path-provisioner` must be pinned to the control plane (so CKA worker disruption tasks don't break PVC provisioning), and node VMs need `openssh-server`, authorized SSH keys, `vim`/`nano`, `etcdctl`/`etcdutl`, and `v1.37.1` upgrade binaries provisioned.
  - `desktop` must have no direct internet egress while reaching `docs-proxy:3128` (`SIM_BLOCK_DIRECT_EGRESS=1` removes default IPv4/IPv6 routes and applies `iptables`/`ip6tables` OUTPUT rules).
  - `instance-1` and `instance-2` run inside their own `apple/container` Linux VMs without host `/sys/fs/cgroup` or `/dev/fuse` bind mounts (`podman` already uses `vfs` storage and `cgroups = "disabled"`).
- **What changed**:
  - Added [scripts/kiac-bootstrap.sh](../scripts/kiac-bootstrap.sh), [scripts/kiac-aux-create.sh](../scripts/kiac-aux-create.sh), and [scripts/kiac-node-provision.sh](../scripts/kiac-node-provision.sh) emitting the standard 8-phase `/shared/boot.json` progress contract, patching `calico.yaml` for VXLAN, and pre-pulling single-arch `arm64` cluster/bank images inside node VMs via `crictl pull`.
  - Updated [images/instance/entrypoint.sh](../images/instance/entrypoint.sh) SSH host aliases to include `kiac-sim-*` and `kiac-aux-*` node names.
  - Updated [images/desktop/Dockerfile](../images/desktop/Dockerfile) and [images/desktop/entrypoint.sh](../images/desktop/entrypoint.sh) to support `SIM_BLOCK_DIRECT_EGRESS=1`.

### 5. Logical-to-`kiac` node name resolution ([banks/_lib/node-names.sh](../banks/_lib/node-names.sh), CKA bank & solutions)

- **Why**: CKA questions `q06`, `q07`, `q13`, `q21`, `q23`, `q24`, and `q26` previously hardcoded `kind` node names (`sim-control-plane`, `sim-worker`..`sim-worker4`, `aux-*-control-plane`), which differ from `kiac`'s `kiac-sim-*` / `kiac-aux-*` node names.
- **What changed**:
  - Added [banks/_lib/node-names.sh](../banks/_lib/node-names.sh) (`resolve_sim_node`), which leaves names untouched in `kind`/Docker mode and maps them via `/shared/node-map` (or live `kubectl get node`) in `kiac` mode.
  - Updated CKA `setup.sh`, `validate.d/*.sh`, and [tests/solutions/cka-mock-01/](../tests/solutions/cka-mock-01/q06.sh) for `q06`, `q07`, `q13`, `q21`, `q23`, `q24`, and `q26`.

### 6. Offline `kiac` verification ([tests/check-kiac.sh](../tests/check-kiac.sh), [tests/check-evidence.sh](../tests/check-evidence.sh))

- **Why**: Provide fast, zero-VM unit checks covering the `kiac` helpers alongside the existing repository gates, and allow `check-evidence.sh` to resolve `/banks/_lib/node-names.sh` imports when testing `validate.d/*.sh` scripts locally.
- **What changed**:
  - Added [tests/check-kiac.sh](../tests/check-kiac.sh) to test `resolve_sim_node` (`node-names.sh`), `dns.py` `/shared/hosts` resolution, and `kiac-bridge.py` + `shim.py` `kind`/`docker` translations in-process against stubbed `kiac` and `container` CLIs.
  - Updated [tests/check-evidence.sh](../tests/check-evidence.sh) `run_check` `sed` rewrite so any `/banks/_lib/*.sh` source (including `node-names.sh`) resolves to the local checkout.
