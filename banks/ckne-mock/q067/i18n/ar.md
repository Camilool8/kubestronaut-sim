<!-- options-digest: 2dcd4d1d953f -->

## Question

يعمل ping بين podين، لكن اتصالات TCP على المنفذ 8080 تفشل. ما السبب الأكثر احتمالاً؟

## Options

- NetworkPolicy L4 أو مشكلة MTU
- ICMP معطل في kernel للعقدتين
- DNS متوقف في namespace
- يحتاج pod إلى صلاحيات root

## Solution

**NetworkPolicy L4 أو مشكلة MTU** هي الإجابة الصحيحة: قد تمر حزم ICMP الصغيرة في مسار يسقط البيانات الأكبر بسبب MTU، وقد تعاملها policy بشكل مختلف. اختبر عبر `nc -zv` وقارن payloads صغيرة وكبيرة وراجع سياسات L4.
