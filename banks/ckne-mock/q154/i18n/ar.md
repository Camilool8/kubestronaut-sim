<!-- options-digest: 29309de73598 -->

## Question

تحتوي NetworkPolicy على policyTypes: [Ingress] لكن الكاتب أضاف أيضاً block باسم egress. ما تأثير block egress؟

## Options

- يُطبق بشكل عادي
- يحجب كل egress
- يسبب validation error
- يُقبل لكنه يُتجاهل

## Solution

**يُقبل لكنه يُتجاهل** هي الإجابة الصحيحة: يتبع enforcement قيمة `policyTypes` لا مجرد وجود الأقسام، فهي وحدها تحدد ما يُنفذ. قد تمر قواعد egress شكلية في code review لكنها لا تعمل فعلياً، وهو فخ شائع في التدقيق والاختبارات.
