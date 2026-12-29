<!-- options-digest: 9aa269be219a -->

## Question

ما الفرق بين قاعدتي ingress التاليتين؟

```
(A) - from: [{namespaceSelector: X}, {podSelector: Y}]
(B) - from: [{namespaceSelector: X, podSelector: Y}]
```

## Options

- (B) غير صحيحة نحوياً ويرفضها apiserver
- لا فرق بينهما
- (A) تمثل OR بين الاثنين، و(B) تمثل AND
- (A) تخص egress فقط و(B) تخص ingress فقط

## Solution

**(A) تمثل OR بين الاثنين، و(B) تمثل AND** هي الإجابة الصحيحة: العناصر المنفصلة في قائمة `from` بدائل بمنطق OR، أما الحقول داخل العنصر نفسه فهي شروط مجتمعة بمنطق AND، لذلك تختار (B) فقط pods ذات Y داخل namespaces ذات X. شرطة YAML إضافية واحدة تغيّر نطاق الوصول بالكامل.
