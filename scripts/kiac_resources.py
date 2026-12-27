"""Track the exact Apple containers created by this checkout, across restarts."""

import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
STATE_DIR = Path(os.environ.get("SIM_KIAC_DIR", ROOT / ".sim-kiac")).resolve()
os.environ["SIM_KIAC_DIR"] = str(STATE_DIR)
os.environ["KUBECONFIG"] = str(STATE_DIR / "kiac-kubeconfig")
AUX = ("aux-sched", "aux-cni", "aux-upgrade", "aux-etcd")
CLUSTERS = ("sim", *AUX)
SERVICES = ("k8s-env", "registry", "docs-proxy", "desktop", "instance-1",
            "instance-2", "conductor", "facilitator")
CONTROL = "sim-control"
LABEL = "org.kubestronaut-sim.state"


def inventory():
    raw = subprocess.check_output(["container", "ls", "--all", "--format", "json"])
    return {item["id"]: item for item in json.loads(raw)}


def owned_service(item):
    return (item["id"] in {"sim-" + s for s in SERVICES}
            and item["configuration"].get("labels", {}).get(LABEL) == str(STATE_DIR))


def record(cluster):
    if cluster not in CLUSTERS:
        raise ValueError("unexpected cluster")
    return STATE_DIR / ("nodes-" + cluster + ".json")


def node_names(cluster, workers):
    if cluster not in CLUSTERS or not 0 <= workers <= (4 if cluster == "sim" else 0):
        raise ValueError("unexpected cluster or worker count")
    return [f"kiac-{cluster}-control-plane"] + [
        f"kiac-{cluster}-worker-{i+1}" for i in range(workers)
    ]


def owned_clusters(items):
    # A name can be reused after an out-of-band deletion. Check creation
    # dates as well before handing out access or resuming/deleting a cluster.
    result = {}
    for cluster in CLUSTERS:
        path = record(cluster)
        if not path.exists():
            continue
        dates = json.loads(path.read_text())
        names = node_names(cluster, len(dates) - 1)
        if set(names) == dates.keys() and all(
            n in items and dates[n] and items[n]["configuration"]["creationDate"] == dates[n]
            for n in names
        ):
            result[cluster] = names
    return result


def create(cluster, workers, options):
    names = node_names(cluster, workers)
    items = inventory()
    if any(n in items for n in names):
        sys.exit(f"Refusing to replace existing nodes for {cluster}")
    subprocess.run(["kiac", "create", "cluster", "--name", cluster,
                    "--workers", str(workers), *options], check=True)
    items = inventory()
    dates = {n: items[n]["configuration"]["creationDate"] for n in names}
    path = record(cluster)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(dates))
    tmp.replace(path)


def delete(cluster):
    if cluster not in owned_clusters(inventory()):
        sys.exit(f"Refusing to delete unmanaged cluster {cluster}")
    subprocess.run(["kiac", "delete", "cluster", "--name", cluster], check=True)
    record(cluster).unlink()


def main(action, *args):
    if action == "create":
        create(args[0], int(args[1]), args[2:])
    elif action == "delete":
        delete(args[0])
    elif action == "purge":
        for name in owned_clusters(inventory()):
            delete(name)
    elif action == "nodes":
        for name in owned_clusters(inventory()).get(args[0], []):
            print(name)
    elif action == "check-services":
        items = inventory()
        for svc in SERVICES:
            name = "sim-" + svc
            if name in items and not owned_service(items[name]):
                sys.exit(f"Refusing to manage {name}: no matching simulator label")
    else:
        sys.exit("unknown resource operation")


if __name__ == "__main__":
    main(*sys.argv[1:])
