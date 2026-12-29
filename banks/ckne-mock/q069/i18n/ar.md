<!-- options-digest: ea823b76cef3 -->

## Question

تشتكي التطبيقات من بطء حل أسماء خارجية مثل api.github.com داخل pods، ويظهر tcpdump عدة NXDOMAIN قبل الجواب الصحيح. ما السبب؟

## Options

- CoreDNS تالف ويرد متأخراً
- TTL للسجل صفر
- توسيع عبر search domains (ndots:5)
- نقص bandwidth بين العقد وCoreDNS

## Solution

**توسيع عبر search domains (ndots:5)** هي الإجابة الصحيحة: مع `ndots:5` يُوسّع أي اسم بأقل من خمس نقاط عبر search domains قبل الاستعلام المطلق، ما يولد عدة NXDOMAIN. تجبر النقطة النهائية الاستعلام المطلق، ويمكن ضبط `dnsConfig.options ndots:1` لكل pod.
