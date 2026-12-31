# Troubleshooting

Indexed by what you see, in the order problems tend to happen.

## Collect this first

```bash
./sim doctor                    # environment preflight
./sim status                    # which containers are up
docker compose logs k8s-env     # the cluster host, where boots fail
```

## Before a boot

Most rows here are something `./sim doctor` or `.\sim.ps1 doctor` reports;
a few are errors you would hit at launch, before doctor ever runs. Run
doctor before a first boot on a new machine.

| Symptom | Cause | Fix |
|---|---|---|
| `docker : NOT REACHABLE` | Daemon not running, or your user cannot reach its socket | Start Docker Desktop, or add yourself to the `docker` group |
| `compose : MISSING` | Compose v2 absent. The v1 `docker-compose` binary is not a substitute | Install the Compose v2 plugin |
| `podman setup : Podman is rootless` | The cluster runs in a privileged container, which rootless Podman cannot give it | macOS: `podman machine set --rootful` on a stopped machine. Linux: run `./sim` with `sudo`. See [Podman](install.md#podman) |
| `podman setup : podman compose needs Docker Compose v2` | `podman-compose` is the provider, or none is installed | Install `docker-compose` |
| macOS runs out of disk with Podman, also after `./sim purge` | The Podman machine does not hand freed space back right away | `podman machine ssh 'sudo fstrim /var'` |
| `This docker command talks to Podman` | The `docker` command is pointed at Podman's socket. The simulator would start, but the exam desktop would have internet access | `SIM_ENGINE=podman ./sim up` |
| `python3 : MISSING` | `./sim` reads JSON with `python3`. Bash launcher only — `.\sim.ps1 doctor` has no such check, since it parses JSON natively | Install `python3`. `up` stops and says so without it |
| `RAM to docker : NGB << LOW` | Under 4 GB reaches Docker. CKAD needs that much, and CKA needs 8 GB | Raise the memory limit in Docker Desktop → Resources |
| `disk for images : NGB << LOW` | Under 25 GB free. CKAD needs that much, and CKA needs 40 GB | Free space, or `./sim purge` to drop an old install's volumes |
| `warm volumes : none` | Not a fault — this is a cold first boot | Expect several minutes. Later boots resume |
| `line endings : N script(s) have CRLF` | A clone made before `.gitattributes` existed checked out `sim`, the `.sh` scripts and `images/k8s-env/preload.txt` as CRLF | Nothing to do — `./sim up` or `.\sim.ps1 up` repairs them in place before building |
| `exec /entrypoint.sh: no such file or directory` | An image was built from that CRLF checkout before a launcher's repair ever ran, so the corruption is baked into the image, not just the clone | `./sim up --build` or `.\sim.ps1 up --build` — it repairs the checkout, then rebuilds |
| `env: 'bash\r': No such file or directory` when running `./sim` itself | `sim`'s own shebang line has a trailing `\r`, so the OS never gets far enough to run the repair inside it. Reachable only on a WSL or Git-Bash checkout made with an old Git for Windows, before it defaulted to LF | Re-clone, or force a re-checkout: `git ls-files -z \| xargs -0 rm -f && git checkout -- .` |
| `.\sim.ps1 cannot be loaded because running scripts is disabled` | Windows blocks unsigned scripts by default | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or `powershell -ExecutionPolicy Bypass -File .\sim.ps1 up` |
| `container OS : windows` | Docker Desktop is in Windows-containers mode | Right-click the tray icon → *Switch to Linux containers* |
| `RAM to docker : NGB << LOW` on Windows | WSL2 allocates itself a fraction of host RAM | Create `%UserProfile%\.wslconfig` with `memory=4GB`, or `memory=8GB` for the CKA bank, then `wsl --shutdown` |

## During a boot

| Symptom | Cause | Fix |
|---|---|---|
| `The environment did not start` | The cluster or its questions could not be set up | Read the printed error, then `./sim logs k8s-env` |
| `Still not ready after 60m 0s` | Boot budget elapsed. It may still be working | `./sim logs k8s-env`. Raise with `SIM_BOOT_BUDGET=<seconds> ./sim up` |
| `Docker is not answering` | Docker is stopped, or still starting | Start it, wait until it says it is running, then run `up` again |
| `Port 8080 is already in use` | Another program has it | Stop that program, or `SIM_PORT=8090 ./sim up` |
| `The images could not be downloaded` | The printed lines say why: disk, network, or Docker Hub's download limit | What was already downloaded is kept, so run `up` again |
| The UI shows boot progress, not the exam selector | Expected. The facilitator answers before the cluster is ready | Wait. The page shows the same phases the terminal does |
| `API server not ready after 180s` on an `up` after a `down` | On older versions the cluster's network could land on the same subnet as a compose network recreated around it, and the API server's port then forwarded out of the wrong interface | Update, then `./sim up`. The boot detects the collision and rebuilds the cluster on a free range, which costs that attempt |
| `kubectl` is `Forbidden` for `kubernetes-admin`, or every Namespace is gone, after `./sim down` and `./sim up` | On older versions etcd's data lived on a tmpfs that did not survive the k8s-env container, so the cluster resumed onto an empty etcd | Update, then `./sim up`. The boot rebuilds such a cluster once; after that, `down` and `up` keep it |
| The next `up` rebuilds from scratch | The volumes were removed. `./sim purge` does this; `./sim down` does not | Use `down` to stop and resume — see [cli.md](cli.md#choosing-between-down-reset-and-purge) |

## During an attempt

| Symptom | Cause | Fix |
|---|---|---|
| Copying in the terminal does not reach the host clipboard | Firefox will not grant the required gesture | Use Chrome, or the Clipboard panel, which works in any browser. Press `?` for shortcuts |
| A pasted em dash arrives as a hyphen | The clipboard channel reduces to ASCII | Expected |
| A documentation page will not load in the exam Firefox | The site is outside the proxy allowlist | Expected — see [SECURITY.md](../SECURITY.md) |
| A question needs an image the cluster does not have | Nothing verifies `images/k8s-env/preload.txt` against what the banks reference | Report it |
| A Pod's image will not pull: `lookup registry-1.docker.io on 172.x.0.1:53: server misbehaving` | An inner Docker network inside k8s-env holds the address of your host's DNS server, so lookups never leave the container. Hosts whose Docker sets `"dns": ["172.17.0.1"]` (Omarchy does) hit this on older versions | Update, then `./sim up`. A cluster network an older version left in the way is rebuilt at boot, which costs that attempt |
| Building an image is slow and disk-hungry | Podman uses the `vfs` storage driver on the instances | Expected. The questions' images are small enough that it measures the same |
| `podman run` reports a cgroup controller is unavailable | Cgroup creation is disabled — podman sits below a hierarchy it does not own | Expected. Plain `podman run` works as typed |
| An Ingress is rejected on `kubectl apply` | The ingress `ValidatingWebhookConfiguration` is left in place, matching the real exam | Fix the Ingress. The rejection is intended |
| An Ingress or NodePort works from the host but the question fails | Host publishing is convenience only. No grading check depends on it | Test in-cluster — see below |

## At grading time

| Symptom | Cause | Fix |
|---|---|---|
| A check scores 0 and the resource looks correct | Questions are graded on behaviour, not on the shape of the YAML | Reproduce the grader's test in-cluster before assuming a bug |
| `Reset failed: <error>` | The conductor's reset job did not settle | Read the error, then `docker compose logs conductor`. Fallback: `./sim purge && ./sim up` |
| You want a score without ending the attempt | Use `./sim grade` | It records no result and touches no session state |

Test the way the graders do — from inside the cluster, not the host:

```bash
kubectl -n <ns> run tmp --rm -it --restart=Never --image=nginx:alpine -- curl -m 5 <svc>
```

## Nothing here matches

1. Rebuild from nothing:

   ```bash
   ./sim purge && ./sim up
   ```

   This destroys eight volumes, including any in-progress attempt. Your
   attempt history survives — see
   [cli.md](cli.md#choosing-between-down-reset-and-purge).

2. If the failure is in the simulator rather than your environment, open
   an issue with the `./sim doctor` output and the relevant
   `docker compose logs`.
