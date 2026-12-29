**`helm rollback web 2`** is correct: Helm keeps the revisions of a release. `helm rollback` takes the release name and a revision number, and applies the manifests of that revision again. The rollback itself becomes a new revision, number 4, so the history stays complete.

Why the others are wrong:

- **`helm history web 2`** — `helm history` only lists the revisions of a release, with their state and date. It is how you find the number to go back to, and it changes nothing. It does not take a revision either.
- **`helm uninstall web 3`** — `helm uninstall` removes a release and the objects it created. It cannot remove one revision and leave the one before it.
- **`helm upgrade web 2`** — `helm upgrade` installs a chart as the next revision, so its second argument is a chart, not a revision number.
