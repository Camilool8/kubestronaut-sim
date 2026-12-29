## Hint 1

`Pending` is not an error state — it is the scheduler saying it has not
found anywhere to put the Pod yet. Nothing in the container logs will
tell you why, because no container was ever created. The reason is in
the Pod's events instead.

Every object carries its recent events, and there are two ways to reach
them: the bottom of `kubectl describe`, or `kubectl get events` filtered
down to the object you care about.

## Hint 2

Compare what the Pod asks for against what a node has. `requests` is what
the scheduler does arithmetic with; `limits` it ignores entirely.

For step 3, a plain `kubectl edit` is refused: the Pod itself does not
accept a change to `spec.containers[].resources`. Two things do work. The
`resize` subresource takes a new request on a Pod that already exists —
look for `--subresource` in `kubectl patch --help`. Or save the Pod to a
file, change the request there, and create the Pod again from it;
`--force` on `replace` does the delete for you.
