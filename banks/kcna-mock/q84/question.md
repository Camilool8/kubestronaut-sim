A Deployment runs 4 replicas and has this update strategy:

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxSurge: 1
    maxUnavailable: 0
```

What happens when its image changes?
