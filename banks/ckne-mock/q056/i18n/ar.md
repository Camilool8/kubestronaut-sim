<!-- options-digest: 4323a64d7526 -->

## Question

عند استخدام Multus مع شبكات ثانوية على عدة عقد، لماذا يكون whereabouts IPAM أفضل من host-local؟

## Options

- لأن host-local يتطلب DHCP خارجياً
- لأن host-local قد يعطي عقدتين IP نفسه
- لأنه أسرع في كل عمليات ADD وDEL
- لأن whereabouts يدعم IPv6 فقط

## Solution

**لأن host-local قد يعطي عقدتين IP نفسه** هي الإجابة الصحيحة: يحفظ `host-local` حالته محلياً على قرص العقدة، لذلك قد تمنح عقدتان العنوان نفسه. يسجل `whereabouts` التخصيصات في CRDs على مستوى الكلاستر ويضمن التفرد عبر المجال كله.
