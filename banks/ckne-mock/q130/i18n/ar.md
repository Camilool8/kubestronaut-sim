<!-- options-digest: 302473b5ee99 -->

## Question

بعد نقل Calico من VXLAN إلى IPIP توقفت حركة pods بين العقد فقط في بيئة cloud. ما السبب الأرجح؟

## Options

- السحابة تحجب IP رقم 4
- زادت MTU تلقائياً
- لم يعد IPIP موجوداً
- لا يدعم kube-proxy IPIP

## Solution

**السحابة تحجب IP رقم 4** هي الإجابة الصحيحة: لا يستخدم IPIP منافذ TCP أو UDP؛ إنه IP protocol 4. قد تسقطه بصمت security groups التي تسمح بـ TCP/UDP/ICMP فقط، بينما يمر VXLAN عبر UDP 4789 أو 8472. اسمح protocol 4 أو عد إلى VXLAN.
