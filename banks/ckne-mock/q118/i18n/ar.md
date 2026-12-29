<!-- options-digest: c2cb01abf1ee -->

## Question

أي manifest يعزل كل pods في namespace عزلاً كاملاً، فلا ingress ولا egress؟

## Options

- حذف كل Services
- policyTypes: [Ingress] فقط
- podSelector: {}، ‏policyTypes: [Ingress, Egress] فقط
- podSelector: {} مع ingress: [{}] وegress: [{}]

## Solution

**podSelector: {}، ‏policyTypes: [Ingress, Egress] فقط** هي الإجابة الصحيحة: اختيار كل pods وإعلان نوعي Ingress وEgress دون قواعد ينفذ total default deny. أما القاعدة الفارغة داخل `[{}]` فتطابق أي مصدر أو وجهة وتسمح بكل شيء، وهي فخ شائع.
