<!-- options-digest: 14c20333d8f4 -->

## Question

Was sind Exemplars in Prometheus, und wie helfen sie beim Troubleshooting von Netzwerk-Latenz?

## Options

- Fertige Grafana-Dashboards
- E-Mail-Alerts mit angehängten Diagrammen
- Backup-Replikas von Prometheus
- Histogramm-Samples mit Trace-IDs

## Solution

**Histogramm-Samples mit Trace-IDs** ist die richtige Antwort: Exemplars sind Samples in Histogramm-Buckets mit Trace-IDs und verknüpfen so Metriken mit Traces: Steigt p99 in Grafana, klickt man das Exemplar des langsamen Buckets und öffnet den exakten Trace (Tempo/Jaeger) — Metriken → Traces → Logs vereint, um den verantwortlichen Hop zu finden.
