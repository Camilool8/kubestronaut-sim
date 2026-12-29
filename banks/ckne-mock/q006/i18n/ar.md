<!-- options-digest: 083d2b15f743 -->

## Question

لإعطاء pod واجهة شبكة ثانية، مثل NIC مخصصة لحركة التخزين، ما الحل والمورد المستخدمان؟

## Options

- إنشاء خدمتين تشيران إلى pod نفسه
- Multus وNetworkAttachmentDefinition
- تفعيل hostNetwork: true
- kubectl expose مع --interfaces=2

## Solution

**Multus وNetworkAttachmentDefinition** هي الإجابة الصحيحة: يعمل `Multus` كـ meta-plugin لـ CNI: يحافظ على الشبكة الافتراضية ويضيف واجهات مثل net1 وnet2 معرفة عبر CRD باسم `NetworkAttachmentDefinition` ويتم اختيارها من annotation ‏`k8s.v1.cni.cncf.io/networks` على pod.
