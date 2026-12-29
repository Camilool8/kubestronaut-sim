<!-- options-digest: 345e409cfe0d -->

## Question

ما أسرع اختبار يتحقق معاً من DNS والاتصال الأساسي في كلاستر جديد؟

## Options

- ping 8.8.8.8 من جهازك
- kubectl get nodes -o wide مع فحص INTERNAL-IP والإصدار
- nslookup لـ Service ‏kubernetes من pod
- kubectl top pods --containers على kube-system

## Solution

**nslookup لـ Service ‏kubernetes من pod** هي الإجابة الصحيحة: ينشئ الأمر `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` ‏pod مؤقتاً ويحل `kubernetes.default.svc.cluster.local`، فيختبر resolv.conf وCoreDNS وخدمة kube-dns ثم يحذف pod. الفشل يوجه مباشرة إلى DNS أو CNI.
