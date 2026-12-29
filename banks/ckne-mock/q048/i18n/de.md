<!-- options-digest: cde1a742caf0 -->

## Question

Um einen Request Ende-zu-Ende durch Gateway → Service A → Service B zu verfolgen — welche Technik wird verwendet?

## Options

- Ping mit NTP-synchronisierten Timestamps
- SNMP-Polling auf den Switches
- kubectl logs -f auf allen Pods
- Tracing mit Propagation von traceparent

## Solution

**Tracing mit Propagation von traceparent** ist die richtige Antwort: Distributed Tracing (OpenTelemetry/Jaeger) korreliert Spans jedes Hops; ohne Propagation des `traceparent`-Headers (W3C Trace Context) werden Spans zu Waisen. Das richtige Werkzeug, um zu finden, wo Latenz entsteht.
