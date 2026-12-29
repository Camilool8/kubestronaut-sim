<!-- options-digest: 1f3a590d219c -->

## Question

أي مورد في Istio ينفذ تفويض L7، مثل السماح فقط لـ ServiceAccount باسم frontend باستدعاء GET /api على backend؟

## Options

- RBAC Role وRoleBinding
- PodSecurityPolicy
- NetworkPolicy أصلية بحقل httpRules
- AuthorizationPolicy للهوية والعملية

## Solution

**AuthorizationPolicy للهوية والعملية** هي الإجابة الصحيحة: تقيّم `AuthorizationPolicy` هوية mTLS أو SPIFFE principal والطريقة والمسار وheaders، فتقدم تفويض L7 لكل workload، ويُكتب ذلك عبر `from.source.principals` و`to.operation`. NetworkPolicy الأصلية تقتصر على L3/L4، وRBAC يتحكم في API لا في حركة الخدمات.
