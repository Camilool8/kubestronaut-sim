#!/usr/bin/env python3
"""Which images a release has to build, and which it can carry over.

An image whose sources did not change since it was last published is published
again under the new tag instead of being rebuilt. Rebuilding gives every layer a new
digest, so an update would download gigabytes to end up with the same files.

usage: image-plan.py <version being released> [--rebuild]

Prints the matrix for the build job as `matrix=<json>` and the images to carry
over as `reuse=<json>`, the form $GITHUB_OUTPUT takes. The reasons go to stderr.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import time

REPO = "docker.io/cjoga/kubestronaut-sim-"
PLATFORMS = {"amd64": "ubuntu-latest", "arm64": "ubuntu-24.04-arm"}

# A carried-over image keeps the packages it was built with, security fixes and
# all, so it is only good for so long.
MAX_AGE_DAYS = 21

# How far back to look for a published image: a release may have failed, or may
# still be building when the next one is planned.
RELEASES_BACK = 10

# How every image is built. A change here builds them all.
RECIPE = ".github/workflows/release.yml"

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


def number(tag):
    return tuple(int(n) for n in tag[1:].split("."))


def earlier_releases(version):
    """The release tags before this one in its own history, newest first."""
    tags = [t for t in git("tag", "--merged", "HEAD").stdout.split()
            if re.fullmatch(r"v\d+\.\d+\.\d+", t) and number(t) < number(version)]
    return sorted(tags, key=number, reverse=True)[:RELEASES_BACK]


def sources_changed(since, paths):
    return git("diff", "--quiet", since, "HEAD", "--", RECIPE, *paths).returncode != 0


def published(ref):
    """{architecture: creation time} of a published image, empty if there is none.

    A registry that is down or refuses to answer is not an image that is missing:
    taking it for one would quietly rebuild everything.
    """
    for attempt in range(1, 5):
        r = subprocess.run(["docker", "buildx", "imagetools", "inspect", ref,
                            "--format", "{{json .Image}}"], capture_output=True, text=True)
        if r.returncode == 0:
            doc = json.loads(r.stdout)
            # One platform comes back as the image itself, several as a map of them.
            images = [doc] if "created" in doc else list(doc.values())
            return {i["architecture"]: i["created"] for i in images if i.get("created")}
        if re.search(r"not found|manifest unknown", r.stderr):
            return {}
        print(f"{ref}: {r.stderr.strip()} (attempt {attempt})", file=sys.stderr)
        time.sleep(int(os.environ.get("RETRY_SECONDS", 20)) * attempt)
    sys.exit(f"the registry did not answer about {ref}")


def age_days(created, now):
    """Go prints nanoseconds, which fromisoformat does not take."""
    stamp = re.sub(r"(\.\d{6})\d*", r"\1", created).replace("Z", "+00:00")
    return (now - datetime.datetime.fromisoformat(stamp)).days


def plan(name, releases, rebuild, now):
    """(release to carry the image over from or None, why)."""
    if rebuild:
        return None, "a rebuild was asked for"
    for release in releases:
        # First, because it costs nothing: Docker Hub counts what it is asked. A
        # change that was taken back in a later release is built once more than
        # it has to be.
        if sources_changed(release, IMAGES[name][2]):
            return None, f"its sources changed since {release}"
        created = published(f"{REPO}{name}:{release}")
        if set(PLATFORMS) <= set(created):
            break
    else:
        return None, "no recent release has it for both processor types"
    age = max(age_days(c, now) for c in created.values())
    if age > MAX_AGE_DAYS:
        return None, f"it is {age} days old"
    return release, f"nothing changed since {release}"


def main(argv):
    rebuild = "--rebuild" in argv
    version = next(a for a in argv if not a.startswith("--"))
    now = datetime.datetime.now(datetime.timezone.utc)
    releases = earlier_releases(version)
    build, reuse = [], []
    for name, (context, dockerfile, _) in IMAGES.items():
        release, why = plan(name, releases, rebuild, now)
        if release:
            print(f"{name}: carried over, {why}", file=sys.stderr)
            reuse.append({"image": name, "from": release})
            continue
        print(f"{name}: built, {why}", file=sys.stderr)
        build += [{"image": name, "arch": arch, "runner": runner,
                   "context": context, "file": dockerfile}
                  for arch, runner in PLATFORMS.items()]
    print("matrix=" + json.dumps({"include": build}))
    print("built=" + json.dumps(sorted({b["image"] for b in build})))
    print("reuse=" + json.dumps(reuse))


if __name__ == "__main__":
    main(sys.argv[1:])
