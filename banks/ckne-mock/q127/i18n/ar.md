<!-- options-digest: a8743b88cee3 -->

## Question

ما الفرق الحقيقي بين hostPort على pod وService من نوع NodePort؟

## Options

- لا فرق
- NodePort يعمل في السحابة فقط
- hostPort أكثر أماناً ويوازن أفضل
- hostPort يفتح فقط على عقدة pod

## Solution

**hostPort يفتح فقط على عقدة pod** هي الإجابة الصحيحة: يربط `hostPort` pod بعقدة بعينها وتحد تعارضات المنافذ من scheduling. أما NodePort فيبرمجه kube-proxy على كل عقدة. الخلط بينهما يسبب حالة يعمل على عقدة ويفشل على البقية.
