<!-- options-digest: 97d140e8ccba -->

## Question

في Gateway API، ما التقسيم الصحيح للأدوار بين Gateway وHTTPRoute؟

## Options

- كلاهما الشيء نفسه وHTTPRoute مجرد اسم جديد
- Gateway يحدد قواعد التوجيه وHTTPRoute يحدد listeners
- Gateway يحدد listeners وHTTPRoute يحدد قواعد التوجيه
- HTTPRoute يستبدل Service وGateway يستبدل Deployment

## Solution

**Gateway يحدد listeners وHTTPRoute يحدد قواعد التوجيه** هي الإجابة الصحيحة: النموذج يفصل الشخصيات: `GatewayClass` للتنفيذ، و`Gateway` للبنية مثل listeners والمنافذ وTLS، و`HTTPRoute` للتطبيق مثل matches وfilters وbackends. يشير route إلى Gateway عبر parentRefs وإلى Services عبر backendRefs.
