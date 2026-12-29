## Hint 1

A restarted container starts a new log. What you see by default belongs
to the run that is going on now, and the run that failed is a different
one. The kubelet still has it.

With three containers in the Pod, say which one you mean every time.

## Hint 2

`kubectl logs` takes `-c` for the container and `--previous` for the run
before the current one.

For the second file, filter the log of `audit` and redirect the result.
Watch the case: the question asks for the word in capitals only. Do this
before anything that would replace the Pod.
