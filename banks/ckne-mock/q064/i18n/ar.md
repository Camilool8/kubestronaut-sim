<!-- options-digest: 82c60d40123d -->

## Question

تبقى عقدة جديدة NotReady مع الحالة container runtime network not ready: cni plugin not initialized. ماذا تفحص؟

## Options

- حالة compaction والمساحة في etcd
- وجود GPU
- هل CNI يعمل ومضبوط هناك
- تشغيل kube-scheduler على العقدة

## Solution

**هل CNI يعمل ومضبوط هناك** هي الإجابة الصحيحة: تعني الحالة أن kubelet لم يجد CNI صالحاً. غالباً لم يبدأ pod الخاص بـ CNI بسبب taints أو image pull، أو لم يكتب ملف الإعداد. دون CNI لا تعمل إلا pods ذات hostNetwork.
