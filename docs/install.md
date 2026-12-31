# Installing

The simulator is eight containers and a Kubernetes cluster sized by the
exam you pick — two nodes for CKAD, five for CKA. What differs by
operating system is the shell that runs the launcher, the way memory
reaches Docker, and whether `python3` is needed at all.

## Prerequisites

| Requirement | Why |
|---|---|
| Docker Engine or Docker Desktop, or rootful [Podman](#podman) on macOS and Linux | Every service is a container |
| Docker Compose v2 (`docker compose`) | The stack is one compose project |
| 4 GB of memory for Docker, **8 GB for CKA** | The exam cluster. [What was measured](#how-much-an-exam-uses) |
| 25 GB of free disk, **40 GB for CKA** | The images and the clusters. [What was measured](#how-much-an-exam-uses) |
| cgroup v2 | The instances run with `cgroup: host` |
| `python3` | `./sim up` and `./sim reset` read JSON with it. **Not needed by `.\sim.ps1`**, which parses JSON natively |
| `curl` | `up`, `reset` and `doctor` poll the facilitator |
| `bash`, or PowerShell 5.1+ on Windows | `./sim` uses `$SECONDS` and `set -o pipefail`; `.\sim.ps1` is the Windows equivalent |

`./sim doctor` — `.\sim.ps1 doctor` on Windows — checks every one of these
and flags what needs attention.

The last three are where the operating systems differ, and how to obtain
them is in the per-OS sections below. `./sim up` stops and says so when
`python3` or `curl` is missing.

## Windows

Windows runs the simulator through PowerShell. WSL2 is still required,
because it is what Docker Desktop runs Linux containers on, but nothing
below asks you to open a WSL shell.

### 1. Install WSL2

Open PowerShell as **Administrator** first — a standard window fails
this command with an access-denied error.

```powershell
wsl --install
```

Reboot when it asks. This provides the Linux kernel Docker Desktop needs;
the simulator never runs inside the distro it creates.

### 2. Install Docker Desktop

In **Settings → General**, confirm *Use the WSL 2 based engine*. The
simulator cannot run in Windows-containers mode — `.\sim.ps1 doctor`
prints `container OS` and flags it unless the value is `linux`.

### 3. Give WSL2 enough memory

WSL2 takes half of your computer's memory unless told otherwise. CKAD needs
4 GB and CKA needs 8 GB. If half is less than that, create
`%UserProfile%\.wslconfig`:

```ini
[wsl2]
memory=8GB
```

Then apply it:

```powershell
wsl --shutdown
```

### 4. Clone and run

```powershell
git clone https://github.com/Camilool8/kubestronaut-sim
cd kubestronaut-sim
.\sim.ps1 doctor
.\sim.ps1 up
```

Then open <http://localhost:8080>.

### If PowerShell refuses to run the script

PowerShell's default execution policy blocks running any local `.ps1`
file, signed or not. Either allow local scripts once:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Or bypass it per run, changing no policy:

```powershell
powershell -ExecutionPolicy Bypass -File .\sim.ps1 up
```

### Running it from WSL instead

The bash launcher works unchanged inside WSL, and gives faster bind
mounts. Clone **inside the WSL filesystem** — a clone under `/mnt/c` puts
every `./banks` and `./tests` read across the Windows boundary, and
`./sim doctor` warns when it sees one.

```bash
cd ~ && git clone https://github.com/Camilool8/kubestronaut-sim
cd kubestronaut-sim && ./sim doctor && ./sim up
```

## How much an exam uses

The most memory that all containers together used, on an Apple silicon Mac with
v0.17.0:

| Exam | Most used |
|---|---|
| CKAD, a whole attempt with 13 tasks solved | 2.2 GB |
| CKA, its five nodes without an attempt | 2.9 GB |
| CKA, an attempt with four tasks that add a cluster of their own, the most a full draw holds | 6.3 GB |

A CKAD attempt was also solved to full marks with the cluster held to 2.5 GB.
KCNA and CKNE run no cluster and need far less.

On disk, the images take about 8 GB. The clusters add 9 GB for CKAD, and 28 GB
for a CKA attempt with four of those tasks, because every node keeps its own
copy of the images it runs.

## macOS

Docker Desktop, and `python3` for the launcher.

### 1. Docker Desktop

In **Settings → Resources**, give Docker at least 4 GB of
memory, or 8 GB if you plan to sit the CKA exam.

### 2. python3

`./sim` reads JSON with it. macOS ships a stub that prompts rather than a
working interpreter:

```bash
xcode-select --install
```

### 3. Clone and run

```bash
git clone https://github.com/Camilool8/kubestronaut-sim
cd kubestronaut-sim
./sim doctor
./sim up
```

Then open <http://localhost:8080>.

Apple Silicon needs nothing extra: every image is published for it.

## Linux

### 1. Docker Engine and the Compose v2 plugin

The v1 `docker-compose` binary is not a substitute. `./sim doctor`
reports `compose : MISSING` when only v1 is present.

### 2. Reach the daemon without sudo

```bash
sudo usermod -aG docker "$USER"
```

Log out and back in. `./sim doctor` reports whether the daemon is
reachable as you.

### 3. cgroup v2

The instances run with `cgroup: host` and bind `/sys/fs/cgroup`, so
cgroup v2 is required. `./sim doctor` prints the version Docker reports.

**Rootless Docker cannot run this stack.** `k8s-env` is a privileged
container.

### 4. python3

`./sim` reads JSON with it — same requirement as macOS, and for the same
reason. Most distributions ship it already; if `python3 --version` fails:

```bash
sudo apt install python3   # Debian/Ubuntu
sudo dnf install python3   # Fedora/RHEL
```

`.\sim.ps1` on Windows does not need it.

### 5. curl

`./sim` asks the simulator how far it is with it. A minimal Debian or RHEL
install may not have it.

### 6. Clone and run

```bash
git clone https://github.com/Camilool8/kubestronaut-sim
cd kubestronaut-sim
./sim doctor
./sim up
```

Then open <http://localhost:8080>.

## Podman

`./sim` runs on Podman on macOS and Linux. It uses Podman when that is the only
engine installed. When Docker is installed too, choose it for every command:

```bash
export SIM_ENGINE=podman
```

Two things are required, and `./sim doctor` checks both:

- **Rootful Podman.** `k8s-env` is a privileged container, so rootless Podman
  cannot run this stack.
- **Docker Compose v2** as the provider of `podman compose`. `podman-compose`
  is not a substitute.

On macOS:

```bash
brew install docker-compose
podman machine init --rootful --cpus 4 --memory 8192 --disk-size 60
podman machine start
./sim doctor
./sim up
```

A machine you already have is changed with `podman machine stop`, then
`podman machine set --rootful --memory 8192`. A rootful machine shows other
containers and images than a rootless one, so the ones you had seem to be gone
until you set it back with `--rootful=false`.

On Linux, start the socket and run every command with `sudo`:

```bash
sudo systemctl enable --now podman.socket
sudo ./sim doctor
sudo ./sim up
```

`.\sim.ps1` on Windows runs on Docker only.

## Updating

```bash
./sim update
```

On Windows:

```powershell
.\sim.ps1 update
```

It gets the new version, downloads only the images that changed, and starts it.
If your copy answers with `usage:` instead, it is from before this command: run
`git pull`, then `./sim up`.

`./sim down` then `./sim up` keeps attempt history and an in-progress
attempt, as [What is kept](taking-an-exam.md#what-is-kept) describes.
`./sim purge` reclaims disk without touching that history.

## When something goes wrong

[TROUBLESHOOTING.md](TROUBLESHOOTING.md#before-a-boot) is indexed by
what you see. Its **Before a boot** section covers everything `doctor`
reports.
