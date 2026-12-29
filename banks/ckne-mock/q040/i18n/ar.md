<!-- options-digest: f814fb2022f3 -->

## Question

في Gateway API، كيف تضبط TLS termination على HTTPS listener؟

## Options

- تركيب الشهادة كـ hostPath في كل kube-proxy
- annotation باسم tls=true على Service
- في Gateway listener عبر tls.certificateRefs
- في HTTPRoute عبر spec.tls.cert

## Solution

**في Gateway listener عبر tls.certificateRefs** هي الإجابة الصحيحة: يعلن listener عن `protocol: HTTPS` و`tls.mode: Terminate` ويشير عبر `certificateRefs` إلى Secrets من نوع `kubernetes.io/tls`. إذا كانت Secret في namespace أخرى يلزم `ReferenceGrant`.
