**It DENIES all traffic in the namespace** is correct: Cruel inversion: having an ALLOW AuthorizationPolicy that matches nothing = nothing is allowed. It's even the idiomatic way to do deny-all. Compare with NetworkPolicy `ingress: [{}]` (allows everything) — the empties have opposite semantics!

Why the others are wrong:

- **It only logs, without blocking** — logging only is what `action: AUDIT` does; with no action set, the policy is ALLOW, and a request that matches no ALLOW rule is denied.
- **A validation error** — an empty spec is valid — it is the documented idiom for deny-all.
- **It allows everything (empty spec = no restriction)** — the inversion is the trap: an ALLOW policy with no rules allows nothing, so everything not matched is denied.
