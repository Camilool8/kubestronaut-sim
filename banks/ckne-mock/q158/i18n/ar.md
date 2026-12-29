<!-- options-digest: a63039b7d450 -->

## Question

في قاعدة from، ما الفرق بين namespaceSelector: {} وبين حذف namespaceSelector؟

## Options

- الـ selector الفارغة تطابق كل namespaces
- الـ selector الفارغة لا تطابق شيئاً
- الـ selector الفارغة غير صالحة
- لا فرق

## Solution

**الـ selector الفارغة تطابق كل namespaces** هي الإجابة الصحيحة: في selectors الخاصة بـ Kubernetes تعني القيمة الفارغة اختيار الجميع. لذلك يفتح `namespaceSelector: {}` المصدر من كل الكلاستر، عكس الاعتقاد أن الفراغ يعني لا شيء.
