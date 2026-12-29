#!/usr/bin/env python3
"""Gives the images of a release their tags.

usage: image-tags.py built      lists what was built in built.txt, for signing
       image-tags.py version    all images get the version, built and carried over
       image-tags.py latest     all of them become `latest`

What was built waits under `<version>-index` until it is signed. The next release
may carry over whatever has a version, and it does not sign that again. `latest`
moves last: it never points at half a release.

A tag is a name for a list of images that is in the registry already, so giving one
takes a single read of that list. `docker buildx imagetools create` reads every
image on it as well, and Docker Hub counts each read: eight images, twice, went
over what an account may read when a few releases came close together.

Reads VERSION, BUILT and REUSE as image-plan.py prints them, and
DOCKERHUB_USERNAME and DOCKERHUB_TOKEN.
"""
import base64
import hashlib
import http.client
import json
import os
import pathlib
import sys
import time
import urllib.error
import urllib.request

REGISTRY = os.environ.get("REGISTRY", "https://registry-1.docker.io")
AUTH = os.environ.get("AUTH", "https://auth.docker.io/token")
REPO = "cjoga/kubestronaut-sim-"
LISTS = ("application/vnd.oci.image.index.v1+json",
         "application/vnd.docker.distribution.manifest.list.v2+json")
KEPT = pathlib.Path("manifests")  # between the steps


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """urllib would send the login along to wherever it is pointed."""
    def redirect_request(self, *_):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def request(url, what, **options):
    for attempt in range(1, 5):
        try:
            with OPENER.open(urllib.request.Request(url, **options), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            why = f"{e.code} {e.read(500).decode(errors='replace')}"
            if e.code < 500 and e.code != 429:
                break
        except (OSError, http.client.HTTPException) as e:
            why = str(e) or type(e).__name__
        print(f"{what}: {why} (attempt {attempt})", file=sys.stderr)
        time.sleep(int(os.environ.get("RETRY_SECONDS", 10)) * attempt)
    sys.exit(f"{what}: {why}")


def token(image):
    login = f"{os.environ['DOCKERHUB_USERNAME']}:{os.environ['DOCKERHUB_TOKEN']}"
    answer = request(f"{AUTH}?service=registry.docker.io&scope=repository:{REPO}{image}:pull,push",
                     f"logging in for {image}",
                     headers={"Authorization": "Basic " + base64.b64encode(login.encode()).decode()})
    return json.loads(answer)["token"]


def read(image, tag):
    raw = request(f"{REGISTRY}/v2/{REPO}{image}/manifests/{tag}", f"reading {image}:{tag}",
                  headers={"Authorization": "Bearer " + token(image), "Accept": ", ".join(LISTS)})
    there = {m.get("platform", {}).get("architecture") for m in json.loads(raw).get("manifests", [])}
    for arch in ("amd64", "arm64"):
        if arch not in there:
            sys.exit(f"{image}:{tag} has no {arch} image")
    return raw


def name(image, tag, raw):
    request(f"{REGISTRY}/v2/{REPO}{image}/manifests/{tag}", f"naming {image}:{tag}", method="PUT", data=raw,
            headers={"Authorization": "Bearer " + token(image), "Content-Type": json.loads(raw)["mediaType"]})
    print(f"{image}:{tag} sha256:{hashlib.sha256(raw).hexdigest()}")


def keep(lists):
    KEPT.mkdir(exist_ok=True)
    for image, raw in lists.items():
        (KEPT / image).write_bytes(raw)


def built():
    lists = {image: read(image, os.environ["VERSION"] + "-index") for image in json.loads(os.environ["BUILT"])}
    keep(lists)
    pathlib.Path("built.txt").write_text("".join(
        f"{hashlib.sha256(raw).hexdigest()}  docker.io/{REPO}{image}\n" for image, raw in lists.items()))


def everything():
    images = json.loads(os.environ["BUILT"]) + [r["image"] for r in json.loads(os.environ["REUSE"])]
    missing = [image for image in images if not (KEPT / image).exists()]
    if missing:
        sys.exit("not read yet: " + ", ".join(missing))
    return {image: (KEPT / image).read_bytes() for image in images}


def version():
    # All of them are read before the first gets a tag.
    lists = {r["image"]: read(r["image"], r["from"]) for r in json.loads(os.environ["REUSE"])}
    keep(lists)
    for image, raw in everything().items():
        name(image, os.environ["VERSION"], raw)


def latest():
    for image, raw in everything().items():
        name(image, "latest", raw)


if __name__ == "__main__":
    {"built": built, "version": version, "latest": latest}[sys.argv[1]]()
