<!-- options-digest: a7bd25504644 -->

## Question

في MCS API، ما الفرق بين ServiceImport من نوع ClusterSetIP ونوع Headless؟

## Options

- ClusterSetIP له VIP واحد وHeadless لا
- لا فرق
- ClusterSetIP لـ IPv4 فقط وHeadless لـ IPv6 فقط
- Headless أسرع دائماً

## Solution

**ClusterSetIP له VIP واحد وHeadless لا** هي الإجابة الصحيحة: يشبه السلوك داخل cluster واحدة: يوفر `ClusterSetIP` VIP للاستهلاك المتوازن، بينما يعرض `Headless` كل backend بسجل مستقل عندما يحتاج العميل إلى instance محددة عبر clusters.
