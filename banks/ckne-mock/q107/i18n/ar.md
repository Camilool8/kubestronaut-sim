<!-- options-digest: 0fdc07936603 -->

## Question

ماذا تضيف ClusterNetworkPolicy مقارنة بـ NetworkPolicy التقليدية؟

## Options

- firewall للإنترنت فقط
- تستبدل RBAC لحركة الشبكة
- نطاق على مستوى الكلاستر وأولوية وأفعال Accept/Deny/Pass
- لا شيء، هي مجرد إعادة تسمية

## Solution

**نطاق على مستوى الكلاستر وأولوية وأفعال Accept/Deny/Pass** هي الإجابة الصحيحة: يوفر مستوى Admin قيوداً إدارية لا يستطيع أصحاب namespaces تجاوزها، بينما يحدد مستوى Baseline الوضع الافتراضي عندما لا تختار أي NetworkPolicy الـ pod. ترتيب التقييم هو Admin ثم NetworkPolicy ثم Baseline. وهي تحل محل AdminNetworkPolicy وBaselineAdminNetworkPolicy السابقتين.
