<!-- options-digest: 14c20333d8f4 -->

## Question

ما هي exemplars في Prometheus وكيف تساعد في تشخيص latency الشبكة؟

## Options

- dashboards جاهزة في Grafana
- تنبيهات email مع charts
- replicas احتياطية لـ Prometheus
- عينات histogram مع trace IDs

## Solution

**عينات histogram مع trace IDs** هي الإجابة الصحيحة: exemplars هي عينات داخل histogram buckets تحمل trace IDs، وهي تربط metrics بـ traces. عند رؤية ارتفاع p99 في Grafana يمكن فتح exemplar للـ bucket البطيء والانتقال إلى trace محددة في Tempo أو Jaeger، فتربط metrics بالـ traces والـ logs.
