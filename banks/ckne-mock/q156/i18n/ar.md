<!-- options-digest: c13130cee87e -->

## Question

pod يستخدم hostNetwork: true يستطيع الوصول إلى pods تحميها NetworkPolicy تسمح فقط بـ podSelectors محددة، والوصول يعمل. لماذا؟

## Options

- يفعل hostNetwork وضع شبكة إداري
- خلل معروف في TCP keepalive
- السياسة لـ TCP والحركة UDP
- تخرج حركته من IP العقدة

## Solution

**تخرج حركته من IP العقدة** هي الإجابة الصحيحة: يظهر hostNetwork pod للشبكة كأنه العقدة نفسها. تعامل CNIs عناوين العقد بشكل خاص لتعمل مثلاً kubelet probes، لذلك قد لا تقيده سياسات هوية pods كما هو متوقع.
