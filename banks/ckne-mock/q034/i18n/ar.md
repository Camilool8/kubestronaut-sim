<!-- options-digest: c2468c33a207 -->

## Question

أي NetworkPolicy تنفذ default deny لحركة ingress لكل pods في namespace؟

## Options

- podSelector: {} مع policyTypes: [Ingress] ومن دون قواعد ingress
- استبعاد namespace من CNI
- podSelector: deny-all مع policyTypes: [Ingress]
- podSelector: {} مع policyTypes: [Ingress] وقاعدة ingress: [{}]

## Solution

**podSelector: {} مع policyTypes: [Ingress] ومن دون قواعد ingress** هي الإجابة الصحيحة: يختار `podSelector: {}` كل pods، وإعلان `policyTypes: [Ingress]` دون قواعد يمنع كل الدخول. انتبه: `ingress: [{}]` يفعل العكس ويسمح بكل شيء.
