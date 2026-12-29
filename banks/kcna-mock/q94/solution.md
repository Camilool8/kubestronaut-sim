**A failed liveness probe restarts the container, while readiness stops traffic** is correct: a liveness probe answers "is this container still working, or should it be killed and restarted?" — the response to failure is corrective, via a restart. A readiness probe answers a different question, "can this Pod currently handle traffic?" — the response to failure is simply to stop sending it requests (by pulling it out of Endpoints) until it reports ready again, which matters especially during startup or a temporary overload.

Why the others are wrong:

- **A liveness probe runs once at startup, while a readiness probe keeps running** — a startup delay of that kind is what a `startupProbe` provides; both liveness and readiness probes run continuously and repeatedly for the container's entire lifetime, on their own configured intervals.
- **A readiness probe checks only HTTP, while a liveness probe checks only TCP** — both probe types support the exact same mechanisms (HTTP GET, TCP socket, and exec command); neither is restricted to one check type.
- **A liveness probe covers the whole Pod, while a readiness probe covers one container** — both probe types are configured per-container within a Pod's spec; neither one is inherently Pod-wide versus container-specific.
