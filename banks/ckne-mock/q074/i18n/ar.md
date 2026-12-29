<!-- options-digest: 5b6697f94a6c -->

## Question

ما فائدة تعريف targetPort باسم، مثل targetPort: http، بدلاً من رقم؟

## Options

- يجعل الاتصال أسرع
- يمكن لكل pod ربط الاسم بمنفذه
- يمنع التعارض مع NodePort
- أسماء المنافذ إلزامية في Gateway API

## Solution

**يمكن لكل pod ربط الاسم بمنفذه** هي الإجابة الصحيحة: مع `targetPort: http` يعرّف كل pod منفذاً باسم http ويمكن أن يختلف رقمه بين الإصدارات. تحله Service لكل pod، وهو مفيد عند migration أو rolling update يغير منفذ التطبيق.
