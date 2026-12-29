#!/usr/bin/env python3
"""Gives the images of a release their tags.

usage: image-tags.py version    every image gets the version, and built.txt lists
                                what was built, for signing
       image-tags.py latest     the same images become `latest`

Two steps, so that `latest` moves last: it never points at half a release, nor at
images that are not signed yet.

A tag is a name for a list of images that is in the registry already, so giving one
takes a single read of that list. `docker buildx imagetools create` reads every
image on it as well, and Docker Hub counts each read: eight images, twice, went
over what an account may read when a few releases came close together.

Reads VERSION, BUILT and REUSE as image-plan.py prints them, and
DOCKERHUB_USERNAME and DOCKERHUB_TOKEN.
"""
import base64
import hashlib
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request

REGISTRY = os.environ.get("REGISTRY", "https://registry-1.docker.io")
AUTH = os.environ.get("AUTH", "https://auth.docker.io/token")
REPO = "cjoga/kubestronaut-sim-"
LISTS = ("application/vnd.oci.image.index.v1+json",
         "application/vnd.docker.distribution.manifest.list.v2+json")
KEPT = pathlib.Path("manifests")  # between the two steps


def request(url, what, **options):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, **options), timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"{what}: {e.code} {e.read(500).decode(errors='replace')}")
    except urllib.error.URLError as e:
        sys.exit(f"{what}: {e.reason}")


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


def version():
    tag = os.environ["VERSION"]
    built = json.loads(os.environ["BUILT"])
    reuse = {r["image"]: r["from"] for r in json.loads(os.environ["REUSE"])}
    # All of them are read before the first gets a tag.
    lists = {image: read(image, tag) for image in built}
    lists.update({image: read(image, source) for image, source in reuse.items()})
    KEPT.mkdir()
    for image, raw in lists.items():
        (KEPT / image).write_bytes(raw)
    for image in reuse:
        name(image, tag, lists[image])
    pathlib.Path("built.txt").write_text("".join(
        f"{hashlib.sha256(lists[image]).hexdigest()}  docker.io/{REPO}{image}\n" for image in built))


def latest():
    kept = sorted(KEPT.glob("*"))
    if not kept:
        sys.exit("nothing to move: run `image-tags.py version` first")
    for file in kept:
        name(file.name, "latest", file.read_bytes())


if __name__ == "__main__":
    {"version": version, "latest": latest}[sys.argv[1]]()
