<!-- options-digest: c826caed7328 -->

## Question

تبلغ التطبيقات عن latency عالية بين خدمتين، وتزداد node_netstat_Tcp_RetransSegs بسرعة على العقد المعنية. ماذا يعني ذلك؟

## Options

- فقد packets في المسار
- DNS بطيء
- يحتاج etcd إلى compaction
- Deployment يفتقد replicas

## Solution

**فقد packets في المسار** هي الإجابة الصحيحة: زيادة TCP retransmissions تعني فقداً في packets في المسار (MTU أو fragmentation أو طوابير ممتلئة أو رابط سيئ). سبب شائع هو MTU غير صحيحة مع overlay مثل VXLAN. تحقق عبر `ping -M do -s 1472` و`tcpdump` وإعداد MTU في CNI.
