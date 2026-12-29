<!-- options-digest: 1b3b7ae03e32 -->

## Question

تحتاج baseline للـ bandwidth والـ latency بين podين على عقدتين محددتين قبل لوم الشبكة على بطء التطبيق. ما الطريقة المباشرة؟

## Options

- kubectl top nodes وقت الذروة
- إضافة replicas ومراقبة الرسوم
- iperf3 بين pods على العقدتين
- قراءة وثائق سعة datacenter

## Solution

**iperf3 بين pods على العقدتين** هي الإجابة الصحيحة: تقيس زوجة iperf3 الحد الفعلي للـ datapath، بما في ذلك overhead الخاص بالـ encapsulation والتشفير. تساعد مقارنة same-node وcross-node على تحديد موضع التدهور.
