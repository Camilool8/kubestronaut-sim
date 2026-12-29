<!-- options-digest: 2db632b7e096 -->

## Question

يجب السماح فقط بـ GET /public/* وحجب POST والمسارات الأخرى باستخدام network policy في CNI. ماذا يتطلب ذلك؟

## Options

- NetworkPolicy أصلية بحقل httpRules
- firewall خارجي فقط
- قواعد L7 مثل CiliumNetworkPolicy
- يكفي endPort لمجال منافذ HTTP

## Solution

**قواعد L7 مثل CiliumNetworkPolicy** هي الإجابة الصحيحة: الفلترة حسب HTTP method وpath تعمل على L7 (في Cilium عبر `toPorts.rules.http`). قد يحقن Cilium proxy شفافاً للتدفقات المشمولة، لذلك تضيف سياسة L7 قفزة proxy وlatency فقط حيث تطبق.
