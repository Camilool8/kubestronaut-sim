<!-- options-digest: e0af7cd19bc9 -->

## Question

ما أسرع اختبار يتحقق معاً من DNS والاتصال الأساسي في كلاستر جديد؟

## Options

- ping 8.8.8.8 من جهازك
- kubectl get nodes -o wide مع فحص INTERNAL-IP والإصدار
- kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local
- kubectl top pods --containers على kube-system

## Solution

**kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local** هي الإجابة الصحيحة: ينشئ الأمر pod مؤقتاً ويحل `kubernetes.default.svc.cluster.local`، فيختبر resolv.conf وCoreDNS وخدمة kube-dns ثم يحذف pod. الفشل يوجه مباشرة إلى DNS أو CNI.
