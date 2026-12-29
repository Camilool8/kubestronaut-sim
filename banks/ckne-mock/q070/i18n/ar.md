<!-- options-digest: ae81dfac22c9 -->

## Question

ما وظيفة NodeLocal DNSCache؟

## Options

- حجب الاستعلامات الخارجية
- DNS cache على كل عقدة
- استبدال CoreDNS
- خدمة سجلات PTR فقط

## Solution

**DNS cache على كل عقدة** هي الإجابة الصحيحة: يعمل NodeLocal DNSCache كـ DaemonSet يعترض الاستعلامات محلياً على عنوان link-local مثل 169.254.20.10، يجيب من cache ويرسل إلى CoreDNS عبر TCP، ما يخفف races في conntrack مع DNS عبر UDP.
