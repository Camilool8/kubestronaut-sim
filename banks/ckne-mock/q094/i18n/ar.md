<!-- options-digest: 90d8f40f6e46 -->

## Question

في Cilium Cluster Mesh، كيف تجعل Service متاحة ومتوازنة عبر جميع clusters المتصلة؟

## Options

- service.cilium.io/global
- فتح NodePort على كل العقد
- نسخ ClusterIP يدوياً
- فقط عبر Ingress مشترك

## Solution

**service.cilium.io/global** هي الإجابة الصحيحة: مع الاسم وnamespace نفسيهما في كل cluster ومع annotation الخاصة بـ global يدمج Cilium backends من كل clusters في الموازنة. ويمكن استخدام `service.cilium.io/affinity: local` لتفضيل المحلي مع failover تلقائي إلى remote.
