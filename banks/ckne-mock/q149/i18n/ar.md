<!-- options-digest: 8f3c9e89de94 -->

## Question

في Inference Extension، كيف يرسل HTTPRoute الحركة إلى InferencePool بدلاً من Service؟

## Options

- مدخل في backendRefs من kind ‏InferencePool
- عبر annotation باسم inference=true
- باستبدال Gateway بـ DaemonSet
- هذا مستحيل لأن backendRefs تقبل Service فقط

## Solution

**مدخل في backendRefs من kind ‏InferencePool** هي الإجابة الصحيحة: حقل `backendRefs` قابل للتوسعة عبر group وkind. عند الإشارة إلى InferencePool ينتقل الاختيار النهائي للـ endpoint إلى EPP الذي يراعي queue وKV-cache وLoRA metrics.
