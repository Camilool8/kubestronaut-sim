# kubestronaut-sim

**[Website](https://camilool8.github.io/kubestronaut-sim/) · [Docs](https://camilool8.github.io/kubestronaut-sim/docs/) · [Course](https://camilool8.github.io/kubestronaut-learn/)**

<img src="site/og.png" width="1200"
     alt="kubestronaut-sim. Practice the Kubernetes exams on your own computer. A free, open-source simulator." />

An open-source exam simulator for the Kubestronaut certifications, run
locally on your own machine.

- Sit a full exam under a real countdown, on a real cluster.
- Retake it as many times as you need.
- Every graded attempt is kept, so you can see which domains are weak.
- Deliberately harder than the real exams.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/progress-dark.webp" />
  <img src="site/shots/progress-light.webp" width="1000"
       alt="The progress screen: a card per certification, a table of every attempt with its mode, date, time and score, and a weakest-domains list built from all attempts." />
</picture>

## Quickstart

**Requirements:** Docker Desktop (or docker + compose v2, or rootful
[Podman](docs/install.md#podman)) with 4 GB of
memory and 25 GB of disk, or 8 GB and 40 GB for the CKA exam (see
[The exams](#the-exams)). Full per-OS steps are in
[docs/install.md](docs/install.md).

```bash
git clone https://github.com/Camilool8/kubestronaut-sim.git
cd kubestronaut-sim
./sim doctor    # preflight: RAM, disk, cgroups, tools
./sim up        # downloads the images the first time
```

On Windows the launcher is PowerShell, and needs no `python3`:

```powershell
git clone https://github.com/Camilool8/kubestronaut-sim.git
cd kubestronaut-sim
.\sim.ps1 doctor
.\sim.ps1 up
```

Then open <http://localhost:8080> and pick an exam. Everything after
`up` happens in the browser.

> **There is no authentication in this stack.** Ports bind to loopback
> only, so a plain `./sim up` is reachable from this machine and nowhere
> else. Taking the exam from another machine is a deliberate opt-in, and
> not one your host firewall covers —
> [SECURITY.md](SECURITY.md#sim_bind) has the setting, what it exposes,
> and what stands in for authentication when you use it.

Nothing is built until you choose an exam. Picking a certification is
what creates its cluster, and the page shows each phase as it completes.

## The exams

| Bank | Engine | Questions | Per attempt | Time | Pass |
|---|---|---|---|---|---|
| CKA Mock Exam | Hands-on | 31 | 16 drawn | 120 min | 66% |
| CKAD Mock Exam | Hands-on | 46 | 17 drawn | 120 min | 66% |
| KCNA Mock Exam | Multiple choice | 97 | 60 drawn | 90 min | 75% |
| CKNE Theory Practice | Multiple choice | 168 | 75 drawn | 90 min | 67% |

- Every draw is stratified to the published curriculum weights.
- CKA and CKAD also mix the draw across three levels — quick, core and
  deep, set by how long a task should take — so an attempt is not a wall
  of long multi-step tasks.
- CKA runs a five-node kind cluster with **root ssh to every node** —
  the control plane included — plus per-question auxiliary clusters for
  the disruptive tasks (scheduler repair, CNI install, kubeadm join
  and upgrade, etcd restore), and a real Gateway API controller. It needs more
  memory than the other banks: 8 GB for Docker.
- CKAD runs against a two-node kind cluster, at the Kubernetes version
  its bank pins.
- KCNA and CKNE ship a full explanation for every question.
- The real CKNE is performance-based; its bank here is multiple choice and
  drills the knowledge behind the five published domains, so a pass is not
  counted on the Kubestronaut path. It can be sat
  in seven languages, picked on the mode screen; see
  [banks/ckne-mock/README.md](banks/ckne-mock/README.md).
- KCSA and CKS appear in the catalog as coming soon.

Hands-on questions are graded on **behaviour**, not on the shape of your
YAML — a policy that actually denies, an Ingress the controller really
routes.

## Taking an exam

Pick a certification and a mode. Training has no clock and allows hints and
solutions, Mastery runs a shorter clock, and Exam runs the exam's own. A
hands-on exam then gives you the questions beside a Linux desktop. Submit, or
let the clock run out, and the score screen shows a verdict for every question.
`./sim down` then `./sim up` resumes where you were, and the clock keeps counting
while the simulator is stopped.

[Taking an exam](docs/taking-an-exam.md) goes through every screen, the three
modes, the keyboard and clipboard, and what is kept.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/mode-dark.webp" />
  <img src="site/shots/mode-light.webp" width="1000"
       alt="The mode screen: Training, Mastery and Exam side by side, each listing its clock and what help it allows, with chips below for narrowing the draw to particular domains." />
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/exam-dark.webp" />
  <img src="site/shots/exam-light.webp" width="1000"
       alt="The exam view: the task on the left, and on the right a Linux desktop where a terminal on instance-2 shows the Deployment manifest that kubectl has just written." />
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="site/shots/score-dark.webp" />
  <img src="site/shots/score-light.webp" width="1000"
       alt="The score screen: a pass against the threshold, a domain breakdown ordered weakest first with one domain flagged below threshold, and a table of per-task verdicts with the points each one earned." />
</picture>

## The cluster you get

A kind cluster sized by the exam you picked
(`spec.environment.nodes` in its bank), carrying:

- **Calico** rather than kindnet, so NetworkPolicies are genuinely
  enforced and policy questions can be graded on behaviour.
- ingress-nginx, pinned to `controller-v1.15.1`. That is its last
  release: the project was retired upstream in March 2026 and will get
  no further patches. The Ingress **API** is not deprecated, and one
  retired controller is not an exam change — see
  [SECURITY.md](SECURITY.md#ingress-nginx-is-retired-upstream) for why
  that is acceptable here and what would force a migration.
- metrics-server, so `kubectl top` shows real numbers and autoscalers
  scale.
- Gateway API CRDs and a real Gateway controller, when the bank asks
  for them (`spec.environment.addons` — the CKA bank does), so Gateway
  and HTTPRoute questions are graded on routes that actually serve.
- A local Helm repository.
- A plain-HTTP registry for the image-building questions.

Test in-cluster, which is what the graders do:

```bash
kubectl -n <ns> run tmp --rm -it --restart=Never --image=nginx:alpine -- curl -m 5 <svc>
```

## Running it for other people

`./sim up` is uncapped and single-user. To put it in front of a group,
deploy the Helm chart in
[`deploy/helm/`](deploy/helm/kubestronaut-sim). It adds a front door:

- Sign-in.
- A capped pool of concurrent sessions, with a queue.
- Attempt history per user, outliving the environment it was made in.

Each candidate gets the whole eight-container stack as one Pod. The
simulator itself is unchanged.

Read [docs/hosting.md](docs/hosting.md) first: a hands-on session runs a
privileged container, so run it on nodes you are willing to rebuild.

## Where it differs from the real exam

Calibration choices, not gaps.

| Divergence | Reason |
|---|---|
| Harder than the real exam | Pass here, be comfortable there. |
| Cluster sized per bank | CKAD's two nodes give headroom for scheduling, affinity and DaemonSet questions and fit in 4 GB — no CKAD question needs the second node, since CKAD has no node-management competency. CKA's five nodes exist because its questions do manage nodes: drain, kubelet repair, taints. |
| Ingress and NodePorts published to your host | Convenience for debugging. No grading check depends on it. |
| Documentation allowlist has no deny-override | Allowing `kubernetes.io` also allows `discuss.kubernetes.io`. |
| Solutions readable in Training | That is the point of the mode. Exam and Mastery keep the gate. |

This is one part of preparing, not the whole of it. It does not replace
working problems out yourself, your own lab, or the Linux Foundation's
training.

## Documentation

The same pages, with search, are at
<https://camilool8.github.io/kubestronaut-sim/docs/>.

| Document | Covers |
|---|---|
| [docs/README.md](docs/README.md) | Index of every guide, by task |
| [docs/install.md](docs/install.md) | Per-OS prerequisites and setup |
| [docs/taking-an-exam.md](docs/taking-an-exam.md) | Screens, modes, reviewing and what is kept |
| [docs/cli.md](docs/cli.md) | `./sim` subcommands, environment variables, host ports |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Symptoms and fixes |
| [docs/hosting.md](docs/hosting.md) | The Helm chart and its values |
| [docs/api.md](docs/api.md) | HTTP API for the facilitator, conductor and hub |
| [docs/bank-spec.md](docs/bank-spec.md) | Question bank format and validator contract |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Building, testing, submitting changes |
| [SECURITY.md](SECURITY.md) | Threat model and boundaries |

## License

- **Code:** Apache-2.0 — see [LICENSE](LICENSE) and [NOTICE](NOTICE).
- **Question banks:** CC BY-SA 4.0 — see [banks/LICENSE](banks/LICENSE).

Created and maintained by [Camilo Joga](https://cjoga.cloud).

Not affiliated with CNCF, The Linux Foundation, or PSI. Kubernetes and
the certification names are trademarks of The Linux Foundation.
