<!-- options-digest: e4582c57a92c -->

## Question

أي أمر يعرض إدخالات connection tracking الخاصة بـ NAT والحالة للتحقيق في ترجمة اتصال pod؟

## Options

- free -m
- lsof -i
- systemctl status conntrack
- conntrack -L

## Solution

**conntrack -L** هي الإجابة الصحيحة: يعرض `conntrack -L` جدول تتبع الاتصالات في kernel (رشّحه عبر `grep <pod-IP>`)، بما في ذلك tuple الأصلي pod→ClusterIP والـ tuple المترجم pod→endpoint بعد DNAT الخاص بـ kube-proxy.
