<!-- options-digest: 97b96e1ea3d0 -->

## Question

ما المقصود بـ LoRA-aware routing في inference gateways؟

## Options

- استخدام NVIDIA GPUs فقط
- تفضيل replicas التي حمّلت adapter
- ضغط الاستجابات
- الموازنة حسب hash للـ prompt على كل replicas

## Solution

**تفضيل replicas التي حمّلت adapter** هي الإجابة الصحيحة: تعرض خوادم مثل vLLM الـ adapters المحملة. يعطي Endpoint Picker أولوية للـ replica التي تملك adapter ساخناً، لأن تبديل adapters يستهلك وقت GPU ويزيد latency لكل الطلبات في الطابور.
