## Hint 1

What a Pod asks for and what it uses are two different things. `describe` shows
the first. The cluster measures the second about every 15 seconds, and one
command reads it.

The busiest Pod of the whole cluster may belong to somebody else. The label is
part of the question.

## Hint 2

```bash
kubectl top pod --help
```

Look for four things: all Namespaces, a label selector, sorting, and the flag that
shows each container by itself.

Redirect only the name into the file.
