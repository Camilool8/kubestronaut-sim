#!/usr/bin/env python3
"""Which images a release has to build, and which it can carry over.

An image whose sources did not change since the last release is published again
under the new tag instead of being rebuilt. Rebuilding gives every layer a new
digest, so an update would download gigabytes to end up with the same files.

usage: image-plan.py <version being released> [--rebuild]

Prints the matrix for the build job as `matrix=<json>` and the images to carry
over as `reuse=<json>`, the form $GITHUB_OUTPUT takes. The reasons go to stderr.
"""
import datetime
import json
import re
import subprocess
import sys

REPO = "docker.io/cjoga/kubestronaut-sim-"
PLATFORMS = {"amd64": "ubuntu-latest", "arm64": "ubuntu-24.04-arm"}

# A carried-over image keeps the packages it was built with, security fixes and
# all, so it is only good for so long.
MAX_AGE_DAYS = 21

# image -> (build context, Dockerfile, paths its content comes from)
CHART = "deploy/helm/kubestronaut-sim/Chart.yaml"  # the UI shows its version
IMAGES = {
    "banks": ("banks", "images/banks/Dockerfile", ["banks", "images/banks"]),
    "k8s-env": ("images/k8s-env", "images/k8s-env/Dockerfile", ["images/k8s-env"]),
    "instance": ("images/instance", "images/instance/Dockerfile", ["images/instance"]),
    "desktop": ("images/desktop", "images/desktop/Dockerfile", ["images/desktop"]),
    "facilitator": (".", "facilitator/Dockerfile", ["facilitator", "ui", CHART, ".dockerignore"]),
    "conductor": ("conductor", "conductor/Dockerfile", ["conductor"]),
    "docs-proxy": ("proxy", "proxy/Dockerfile", ["proxy"]),
    "hub": (".", "hub/Dockerfile", ["hub", "ui", CHART, ".dockerignore"]),
}


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True)


def previous_tag(version):
    """The newest release tag this one descends from, or None."""
    r = git("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*.[0-9]*.[0-9]*",
            "--exclude", version, "HEAD")
    return r.stdout.strip() or None if r.returncode == 0 else None


def sources_changed(previous, paths):
    return git("diff", "--quiet", previous, "HEAD", "--", *paths).returncode != 0


def published(ref):
    """{architecture: creation time} of a published image, empty if there is none."""
    r = subprocess.run(["docker", "buildx", "imagetools", "inspect", ref,
                        "--format", "{{json .Image}}"], capture_output=True, text=True)
    if r.returncode != 0:
        return {}
    try:
        doc = json.loads(r.stdout)
    except ValueError:
        return {}
    # One platform comes back as the image itself, several as a map of them.
    images = [doc] if "created" in doc else list(doc.values())
    return {i["architecture"]: i["created"] for i in images if i.get("created")}


def age_days(created, now):
    """Go prints nanoseconds, which fromisoformat does not take."""
    stamp = re.sub(r"(\.\d{6})\d*", r"\1", created).replace("Z", "+00:00")
    return (now - datetime.datetime.fromisoformat(stamp)).days


def why_build(name, previous, rebuild, now):
    """The reason an image has to be built, or None when it can be carried over."""
    if rebuild:
        return "a rebuild was asked for"
    if previous is None:
        return "there is no earlier release"
    if sources_changed(previous, IMAGES[name][2]):
        return f"its sources changed since {previous}"
    created = published(f"{REPO}{name}:{previous}")
    missing = sorted(set(PLATFORMS) - set(created))
    if missing:
        return f"{previous} has no {' or '.join(missing)} image"
    age = max(age_days(c, now) for c in created.values())
    if age > MAX_AGE_DAYS:
        return f"it is {age} days old"
    return None


def main(argv):
    rebuild = "--rebuild" in argv
    version = next(a for a in argv if not a.startswith("--"))
    now = datetime.datetime.now(datetime.timezone.utc)
    previous = previous_tag(version)
    build, reuse = [], []
    for name, (context, dockerfile, _) in IMAGES.items():
        reason = why_build(name, previous, rebuild, now)
        if reason is None:
            print(f"{name}: carried over from {previous}", file=sys.stderr)
            reuse.append({"image": name, "from": previous})
            continue
        print(f"{name}: built, because {reason}", file=sys.stderr)
        build += [{"image": name, "arch": arch, "runner": runner,
                   "context": context, "file": dockerfile}
                  for arch, runner in PLATFORMS.items()]
    print("matrix=" + json.dumps({"include": build}))
    print("built=" + json.dumps(sorted({b["image"] for b in build})))
    print("reuse=" + json.dumps(reuse))


if __name__ == "__main__":
    main(sys.argv[1:])
