<!-- options-digest: 0e02fbfa3084 -->

## Question

Streaming-(SSE-)Requests eines LLM hinter einem Gateway brechen nach ~30 s ab. Was ist der richtige Fix?

## Options

- Die Gateway-/HTTPRoute-Timeouts erhöhen
- TLS deaktivieren, um die Handshake-Latenz zu senken
- Den Kernel-Keepalive senken
- Den Service auf UDP umstellen, das keine Timeouts kennt

## Solution

**Die Gateway-/HTTPRoute-Timeouts erhöhen** ist die richtige Antwort: Proxies setzen Standard-Timeouts (30–60 s). Token-Streaming erfordert höhere `timeouts.request`/`backendRequest` an der HTTPRoute (GEP-1742) o. Ä., und Buffering für SSE deaktiviert zu lassen.
