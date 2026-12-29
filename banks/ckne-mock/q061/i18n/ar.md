<!-- options-digest: 7c7c9b657a80 -->

## Question

ما الذي يجب ضبطه لكلاستر dual-stack يعمل بـ IPv4 وIPv6؟

## Options

- تبديل CNI فقط
- لا يدعم Kubernetes dual-stack
- إضافة سجلات AAAA إلى CoreDNS فقط
- مجالا CIDR للـ pods وServices

## Solution

**مجالا CIDR للـ pods وServices** هي الإجابة الصحيحة: يتطلب dual-stack مجالين في control plane (`--cluster-cidr` و`--service-cluster-ip-range`، بلوكان لكل منهما) وCNI متوافقاً، ومع كل Service حقلي `ipFamilyPolicy` و`ipFamilies`. تحصل pods على عنوان من كل عائلة في `status.podIPs`.
