# Solution 28

## What to look at

```bash
k -n eridanus get pod
# NAME                          READY   STATUS    RESTARTS      AGE
# settlement-6c9f7d8b5d-x2kqp   3/3     Running   1 (8m ago)    8m
```

Everything is ready and there is one restart. To see whose, and how the
run before ended:

```bash
k -n eridanus describe pod -l app=settlement
# gateway:
#   Last State:  Terminated
#     Reason:    Error
#     Exit Code: 1
```

## The commands

```bash
k -n eridanus logs deploy/settlement -c gateway --previous
# gateway: starting
# gateway: loading settlement routes
# gateway: FATAL route table rejected, error code GW-XXXXXXXX
```

Put the code alone in the first file. Yours is different from the one
shown here:

```bash
k -n eridanus logs deploy/settlement -c gateway --previous \
  | grep -o 'GW-[0-9A-F]*' > /opt/course/28/error-code
```

Then the audit lines:

```bash
k -n eridanus logs deploy/settlement -c audit \
  | grep -w DENIED > /opt/course/28/denied.log
```

## The reason

The kubelet keeps a log file per run of a container. `kubectl logs` reads
the current run. `--previous` reads the last terminated one, and only the
last one: after a second restart this code would be gone, and deleting the
Pod removes it at once. So read the logs before you try any fix.

`grep -w DENIED` matches the word in capitals. With `-i` you would also
pick up the line about a retry after an earlier refusal, which was
allowed.

## How to verify

```bash
cat /opt/course/28/error-code
cat /opt/course/28/denied.log
```

One code on its own, and three lines from `audit`, each with `DENIED`.
