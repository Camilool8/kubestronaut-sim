<!-- options-digest: 645fa61f16e6 -->

## Question

أي API توحّد اكتشاف الخدمات بين عدة clusters، وما نطاق DNS الذي تستخدمه؟

## Options

- ExternalDNS مع external.local
- ClusterFederation v1 API مع federated.local
- ServiceExport/ServiceImport مع clusterset.local
- NodePort مشترك مع nodes.local

## Solution

**ServiceExport/ServiceImport مع clusterset.local** هي الإجابة الصحيحة: في MCS API يؤدي تصدير Service عبر `ServiceExport` إلى إنشاء `ServiceImport` في clusters الأخرى، ويمكن حلها باسم `svc.ns.svc.clusterset.local`. من التطبيقات Cilium Cluster Mesh وSubmariner وGKE MCS.
