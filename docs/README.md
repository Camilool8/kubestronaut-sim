# Documentation

Guides for kubestronaut-sim, grouped by the task you are doing.

With Docker running, the shortest way to a first exam is:

```bash
git clone https://github.com/Camilool8/kubestronaut-sim.git
cd kubestronaut-sim
./sim doctor
./sim up
```

## Get started

- [Install](install.md): per-OS setup, including the clone.
- [Taking an exam](taking-an-exam.md): sit one, then read the verdicts.
- [Updating](install.md#updating): pull a release and restart without losing an attempt.

## Use it

- [Command reference](cli.md): `./sim` subcommands, environment variables and host ports.
- [Session behaviour](taking-an-exam.md#what-is-kept): what `down` and `up` keep.
- [Troubleshooting](TROUBLESHOOTING.md): symptoms and fixes.

## Extend it

- [Write a question bank](bank-spec.md): the bank format and the validator contract.
- [API](api.md): HTTP API for the facilitator, conductor and hub.
- [Contributing](../CONTRIBUTING.md): building, testing and submitting changes.

## Run it for a group

- [Self-host for a group](hosting.md): the Helm chart and its values.
- [Security](../SECURITY.md): threat model and boundaries.
