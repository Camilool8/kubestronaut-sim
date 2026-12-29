**Delivery keeps a manual approval before production; deployment does not** is correct: both practices assume code is kept in a continuously releasable state through automated building and testing. The difference is entirely about that last step — delivery stops just short of production and waits for a human decision, while deployment removes that gate and ships automatically.

Why the others are wrong:

- **Delivery applies only to containerized apps; deployment applies to any app** — neither practice is tied to any particular packaging technology; both predate widespread container adoption and apply equally to containerized and non-containerized software.
- **Deployment runs tests before merging; delivery runs them after merging** — both practices run their automated test suites as part of the same pipeline, before a release candidate is considered ready; the distinction is not about test ordering.
- **Delivery requires a canary release; deployment requires a blue-green one** — canary and blue-green are release STRATEGIES that either practice can use during its final rollout step; neither delivery nor deployment mandates one specific strategy.
