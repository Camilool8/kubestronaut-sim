<!-- options-digest: 5ba274bad91b -->

## Question

ماذا تضيف ClusterNetworkPolicy مقارنة بـ NetworkPolicy التقليدية؟

## Options

- firewall للإنترنت فقط
- تستبدل RBAC لحركة الشبكة
- نطاق cluster وأولوية وDeny/Pass
- لا شيء، هي مجرد إعادة تسمية

## Solution

**نطاق cluster وأولوية وDeny/Pass** هي الإجابة الصحيحة: يوفر مستوى Admin قيوداً إدارية لا يستطيع أصحاب namespaces تجاوزها، بينما يحدد مستوى Baseline الوضع الافتراضي عندما لا تختار أي NetworkPolicy الـ pod. ترتيب التقييم هو Admin ثم NetworkPolicy ثم Baseline. وتأخذ قواعدها الأفعال `Accept` و`Deny` و`Pass`. وهي تحل محل AdminNetworkPolicy وBaselineAdminNetworkPolicy السابقتين.
