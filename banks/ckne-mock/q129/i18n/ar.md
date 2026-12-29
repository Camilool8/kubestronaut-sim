<!-- options-digest: 95d57df659d8 -->

## Question

يعمل kube-proxy في وضع iptables. ترسل ping إلى ClusterIP الخاصة بـ Service ولا تحصل على رد، لكن curl على منفذ Service يعمل. لماذا؟

## Options

- يتطلب ICMP خدمة NodePort
- Service معطلة وcurl يستخدم cache
- الـ VIP عبارة عن قواعد DNAT ولا توجد واجهة ترد على ICMP
- firewall يحجب curl

## Solution

**الـ VIP عبارة عن قواعد DNAT ولا توجد واجهة ترد على ICMP** هي الإجابة الصحيحة: في هذا الوضع لا يُسند VIP إلى أي واجهة؛ تترجم قواعد iptables فقط `VIP:port`. أما في وضع IPVS فيوجد الـ VIP على واجهة dummy، لذلك يمكنه الرد. اختبر Services عبر `nc -zv` أو `curl` لا عبر ping.
