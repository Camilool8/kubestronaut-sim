<!-- options-digest: 77c69b826b8e -->

## Question

أي filter في HTTPRoute يضيف header مثل X-Env: prod إلى كل طلب يرسل إلى backend؟

## Options

- requestHeaderModifier
- corsPolicy
- urlRewrite
- responseHeaderModifier

## Solution

**requestHeaderModifier** هي الإجابة الصحيحة: يضيف `RequestHeaderModifier` headers أو يعدلها أو يحذفها في مسار الطلب. يغيّر URLRewrite hostname أو path، بينما ينسخ RequestMirror الحركة إلى backend آخر.
