<!-- options-digest: 4661d5656d06 -->

## Question

إضافة إلى هوية workload عبر mTLS، كيف تتحقق من JWT الخاص بالمستخدم النهائي في الطلبات الواصلة إلى Service في Istio؟

## Options

- RequestAuthentication + AuthZ
- NetworkPolicy أصلية بحقل jwt
- Basic Auth داخل ConfigMap
- التحقق في frontend فقط

## Solution

**RequestAuthentication + AuthZ** هي الإجابة الصحيحة: تحدد `RequestAuthentication` issuer ومفاتيح JWKS للتحقق من token، لكنها وحدها ترفض tokens غير الصالحة فقط. تفرض `AuthorizationPolicy` مع `requestPrincipals: ["*"]` وجود token صالح.
