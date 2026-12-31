# CLI and configuration

`./sim` is a bash wrapper around `docker compose`, or `podman compose`. `.\sim.ps1` is the same
in PowerShell for Windows — see [install.md](install.md). CI holds the two to
the same commands, the same usage string, and the same exit code for argv
either one refuses, `purge --all` and its casing included
(`tests/check-sim-parity.sh`), and runs the same scenarios on both
(`tests/check-launcher.sh`). The configuration is where they differ on
purpose: the environment variables below have `sim.ps1` flags, listed
alongside them.

Everything after `./sim up` can also be done in the browser at
`http://localhost:8080`.

## Prerequisites

Docker, Compose v2, RAM, disk, and the three host tools `./sim` shells
out to. The list, what each is needed for, and how to obtain it on each
operating system are all in
[install.md](install.md#prerequisites) — including why `python3` and
`curl` are not optional for `./sim`, and why `.\sim.ps1` needs neither.

`./sim doctor` checks every one of them.

## Commands

| Command | Does | Destroys |
|---|---|---|
| `./sim up [exam]` | Starts the simulator, and loads an exam if you name one | Nothing |
| `./sim open` | Opens it in the browser | Nothing |
| `./sim update` | Gets the newest version and starts it | Downloaded images of earlier versions |
| `./sim down` | Stops the stack. Volumes survive | Nothing |
| `./sim purge` | `down`, then removes eight volumes | Everything except attempt history |
| `./sim purge --all` | `down -v`. Prints what it will destroy first | All nine volumes, **including every attempt ever graded** |
| `./sim doctor` | Preflight: host, Docker, Compose, container OS, `python3`, line endings, RAM, disk, cgroups, volumes, docker access (Linux), clone location (WSL), exam UI | Nothing |
| `./sim reset` | Rebuilds the environment for a fresh attempt | Session, work directories, home folders, podman stores, registry, cluster |
| `./sim logs [service]` | Follows what the containers print | Nothing |
| `./sim ssh [instance]` | Shell on an instance, default `instance-1` | Nothing |
| `./sim status` | `docker compose ps` | Nothing |
| `./sim grade` | Read-only scoreboard against the environment as it stands | Nothing |
| `./sim help` | The commands. Also the default with no argument | Nothing |

### Choosing between down, reset and purge

| Goal | Command |
|---|---|
| Stop now, resume the same attempt later | `./sim down` |
| Start a fresh attempt on the same exam | `./sim reset` |
| Reclaim disk | `./sim purge` |
| Erase every attempt this machine has graded | `./sim purge --all` |

`purge` keeps the `state` volume. `--all` is the deliberate way to lose
it — export from the app first.

### up

```text
$ ./sim up ckad
Kubestronaut Simulator v0.16.0
  ✓ Docker is running
  ✓ Images for v0.16.0 downloaded (4m 10s)
  ✓ Containers started (9s)
  ✓ Simulator ready (4s)
  ✓ ckad-mock-01 loaded (1m 2s)

ckad-mock-01 is ready at http://localhost:8080
```

| Form | Does |
|---|---|
| `./sim up` | Starts the simulator with no exam loaded. Nothing else is built until you choose one in the browser |
| `./sim up ckad` | Also loads that exam. The start of the name is enough. If another exam is loaded, it switches |
| `./sim up --build` | Builds the images from this copy instead of downloading them |
| `./sim up --verbose` | Prints everything docker says |

**Where the images come from.** A release publishes its images for Intel, AMD
and ARM. `up` downloads the ones for the release your copy is on, once. It
builds them here instead when:

- you ask for it with `--build`;
- a file that goes into an image differs from that release, or is new;
- git cannot find that release's tag, as in a fork without tags;
- the release is not published yet.

A copy from a ZIP file has no git history to compare with, so it always
downloads. Use `--build` if you changed it.

**When something fails,** `up` shows the end of docker's output, what to do
about the common causes, and where the rest is: `.sim/last-run.log`, which
starts empty on every run. It exits 1.

**While an attempt is prepared or in progress,** `up` only starts what is
stopped, also after a restart of the computer. It replaces no container, so a
new version, port or setting waits until the attempt ends. After `./sim down`
the containers are gone, and `up` makes new ones for the same attempt. Another
exam does not load either. End the attempt in the browser first.

**Use `./sim up`, not `docker compose up`.** Compose alone does not know which
images `up` chose, and builds its own.

### update

Runs `git pull --ff-only`, starts the new version, and then removes the
downloaded images of earlier versions. It refuses while an attempt is in
progress. Attempts and their history stay.

Copies from before `./sim update` existed built their images under other names,
which nothing uses any more. See what is there, then remove it:

```bash
docker image ls 'kubestronaut-sim-*'
docker image rm $(docker image ls -q 'kubestronaut-sim-*')
```

### reset

Requires a running stack. It drives the conductor through the
facilitator, in five phases:

1. `end-session`
2. `wipe-instances`
3. `recreate-cluster`
4. `restart-instances`
5. `verify`

`recreate-cluster` is a purge, not a repair: it force-deletes the main
`sim` kind cluster **and every `aux-*` cluster** a question's setup may
have built, then re-runs bootstrap from scratch. That is the recovery
half of the freedom model — a candidate with root on every node is
never fenced off from breaking the cluster, because a clean board is
always this one command away. Switching banks purges the same way.

`restart-instances` restarts the exam machines and the desktop with clean
home folders: files, command history and open terminals of the last attempt
are gone. A plain restart of a container keeps them.

Cached images are kept, so a reset needs no network. To switch exams, use
the Exams page or `./sim up <exam>` rather than `reset`.

### grade

Scores the environment as it stands, without touching session state.

- On an unpooled bank it scores the whole bank.
- On a [pooled](bank-spec.md#pooling-a-bank-specexamlength) bank it
  scores the open attempt's drawn subset, because only drawn questions
  are ever seeded.
- With no attempt open on a pooled bank it warns on stderr and grades
  the pool anyway.
- Hands-on banks only. An MCQ bank's answers live in the session, so
  `grade` refuses rather than printing a misleading 0%.

It never resumes the attempt, arms a timer, or writes the session file,
which is what lets it run beside the live server.

### doctor

The disk check runs `alpine:3.21`, so the first `doctor` on a clean
machine pulls that image.

## Configuration variables

| Variable | Default | `sim.ps1` flag | Purpose |
|---|---|---|---|
| `SIM_ENGINE` | `docker`, or `podman` when only that is installed | — | The container engine. `sim.ps1` accepts `docker` only. See [Podman](install.md#podman) |
| `SIM_BIND` | `127.0.0.1` | `up -Bind <address>` | Host interface every published port binds to |
| `SIM_PORT` | `8080` | — | Port of the exam page. `up` remembers it for every later command. `SIM_PORT=8080 ./sim up` goes back |
| `SIM_ALLOWED_HOSTS` | unset | — | Extra host names the UI on `8080` answers to |
| `SIM_BUILD` | unset | — | `1` is the same as `--build` |
| `SIM_VERBOSE` | unset | — | `1` is the same as `--verbose` |
| `SIM_BOOT_BUDGET` | `3600` | `up <exam> -BootBudget <seconds>` | Seconds `up` waits for an exam's environment |
| `SIM_SHELL_BUDGET` | `300` | `up -ShellBudget <seconds>` | Seconds a bare `./sim up` waits for the shell |
| `BANK` | unset | — | Exam to activate, first boot only |
| `PRELOAD` | `full` | — | Build arg for `images/k8s-env`, used by `up --build` |
| `SESSION_DURATION_OVERRIDE` | unset | — | Replaces the bank's exam duration |

Where `sim.ps1` has no flag, set the variable first: `$env:SIM_PORT = 8090`.

### SIM_BIND

```bash
./sim up                        # default: 127.0.0.1, this machine only
SIM_BIND=0.0.0.0 ./sim up       # opt in, reaches your whole LAN
```

```powershell
.\sim.ps1 up                       # default: 127.0.0.1, this machine only
.\sim.ps1 up -Bind 0.0.0.0         # opt in, reaches your whole LAN
```

The default is set in one place, `${SIM_BIND:-127.0.0.1}` on every
published port in `docker-compose.yaml`. Neither launcher sets it —
`-Bind` only exports `SIM_BIND` when you pass it — so a direct `docker
compose up` binds loopback too.

What that default is defending, and what you take on by changing it, is
[SECURITY.md](../SECURITY.md#sim_bind). Read it before `0.0.0.0`: there
is no authentication anywhere in this stack, and your host firewall does
not cover a published port.

The UI answers to IP addresses, `localhost`, `.localhost` and `.local`
names, and names without a dot. Reaching it by any other name,
`host.docker.internal` included, returns
`421` until you list the name in `SIM_ALLOWED_HOSTS`, comma separated,
with a leading `*.` for subdomains
([why](../SECURITY.md)). Write host names only, with no scheme or path.
A reverse proxy in front must keep the `Host` header: over plain http every
write is refused otherwise. Listing the exact name you open only lets the
desktop connect.

```bash
SIM_BIND=0.0.0.0 SIM_ALLOWED_HOSTS=sim.home.arpa ./sim up
```

```powershell
$env:SIM_ALLOWED_HOSTS = 'sim.home.arpa'; .\sim.ps1 up -Bind 0.0.0.0
```

### SIM_BOOT_BUDGET

Bounds the wait, not the boot — the environment carries on building
after the command exits 1.

```bash
SIM_BOOT_BUDGET=7200 ./sim up ckad-mock-01
```

### SIM_SHELL_BUDGET

The same idea for a bare `./sim up`, which waits for `idle` rather than
`ready`. Smaller because it covers only a container runtime and a chart
repository — about eight seconds — and never waits for a cluster.

```bash
SIM_SHELL_BUDGET=600 ./sim up
```

### BANK

Applies **only on a first boot**.

- `bootstrap.sh` writes `/shared/bank` if it does not exist, and reads
  it if it does.
- The facilitator, the instances and the docs proxy all prefer that file
  over their `BANK` environment.
- Once the shared volume exists, the conductor owns the active bank and
  `BANK` is ignored.

It is there for running compose by hand. `./sim up <exam>` does not use it: it
asks the running simulator to switch, so it works at any time.

### PRELOAD

| Value | Effect |
|---|---|
| `full` (default) | Bakes every Calico, ingress-nginx and workload image in as tarballs, so a reset needs no network |
| `none` | Skips it. What CI builds with, to check the Dockerfile still builds. The nodes then have no ssh server, so CKA tasks that use ssh to a node cannot be seeded or solved |

```bash
PRELOAD=none ./sim up --build
```

### SESSION_DURATION_OVERRIDE

Any Go duration string. Reaches `exam` and `speed` attempts, and
deliberately not Training, which has no clock to override.

```bash
SESSION_DURATION_OVERRIDE=20s ./sim up
./sim up                                 # back to normal
```

A development affordance, read unguarded at startup. `tests/smoke.sh`
uses it to exercise auto-expiry.

## Host ports

| Host port | Container | Reaches |
|---|---|---|
| `8080`, or [`SIM_PORT`](#configuration-variables) | `facilitator:8080` | Exam UI, HTTP API, desktop proxy, conductor control proxy — see [api.md](api.md) |
| `8081` | `k8s-env:80` | ingress-nginx over HTTP. Send a `Host:` header, or add an `/etc/hosts` entry |
| `8443` | `k8s-env:443` | ingress-nginx over HTTPS |
| `30080-30082` | `k8s-env:30080-30082` | NodePort Services on those three ports |

- Every one of them binds `127.0.0.1` unless you set
  [`SIM_BIND`](#sim_bind), so they answer on this machine only.
- Ports 80 and 443 inside `k8s-env` are the kind control-plane node's
  own published ports, bound by ingress-nginx via `hostPort`.
- The `30080-30082` band is offset on the host so it never contends
  with whatever else is listening.
- **No `validate.d` check may depend on any of these.** The host path is
  for you, not for grading — see [bank-spec.md](bank-spec.md).
