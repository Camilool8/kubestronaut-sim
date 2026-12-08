# Documentation

Guides for kubestronaut-sim, grouped by the task you are doing.

## Get started

- [Install](install.md): per-OS setup, including the clone.
- [Using `kiac` on Apple Silicon](kiac.md): running without Docker using `kiac` and `apple/container`, plus technical architecture notes.
- [Taking an exam](../README.md#taking-an-exam): sit one, then read the verdicts.
- [Updating](install.md#updating): pull a release and restart without losing an attempt.

## Use it

- [Command reference](cli.md): `./sim` subcommands, environment variables and host ports.
- [Session behaviour](../README.md#session-behaviour): what `down` and `up` keep.
- [Troubleshooting](TROUBLESHOOTING.md): symptoms and fixes.

## Extend it

- [Write a question bank](bank-spec.md): the bank format and the validator contract.
- [API](api.md): HTTP API for the facilitator, conductor and hub.
- [Contributing](../CONTRIBUTING.md): building, testing and submitting changes.

## Run it for a group

- [Self-host for a group](hosting.md): the Helm chart and its values.
- [Security](../SECURITY.md): threat model and boundaries.
