<!-- options-digest: db1ce0e8f19e -->

## Question

ماذا يطابق HTTPRoute لا يحتوي أي matches على الإطلاق؟

## Options

- لا شيء لأن matches إلزامي
- كل الحركة، مثل PathPrefix /
- GET / فقط
- HTTPS فقط

## Solution

**كل الحركة، مثل PathPrefix /** هي الإجابة الصحيحة: عند غياب matches يُفترض `PathPrefix /` على hostname أو listener المطابق. ومع قواعد الأولوية قد يعمل كـ catch-all، لذلك يمكن لroute موضوعة في المكان الخطأ أن تخدم طلبات غير متوقعة.
