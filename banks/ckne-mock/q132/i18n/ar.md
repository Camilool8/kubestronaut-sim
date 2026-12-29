<!-- options-digest: 1d6b4015f3d3 -->

## Question

يستخدم CNI قيمة MTU 1450 على واجهات pods، وتدعم الشبكة الفيزيائية jumbo frames بحجم 9000. أي إعداد يعطي أفضل أداء مع VXLAN؟

## Options

- تعطيل VXLAN
- MTU 65535 في pods
- رفع MTU: ‏9000 للفيزيائية و8950 للـ pods
- الإبقاء على 1450 لأنه إلزامي مع VXLAN

## Solution

**رفع MTU: ‏9000 للفيزيائية و8950 للـ pods** هي الإجابة الصحيحة: الحد الأقصى لـ pod هو MTU الفيزيائية ناقص overhead، نحو 50 بايت لـ VXLAN. مع jumbo frames من البداية للنهاية يمكن ضبط pods على 8950 لتحسين throughput، ويجب رفع الجانبين معاً.
