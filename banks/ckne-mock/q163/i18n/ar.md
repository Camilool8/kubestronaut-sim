<!-- options-digest: aad77fdf76c6 -->

## Question

تبلغ التطبيقات عن DNS timeouts متقطعة مدتها بالضبط 5 ثوان تحت الحمل. ما السبب التقليدي؟

## Options

- كابل شبكة سيئ
- CoreDNS بطيء دائماً تحت الحمل
- TTL صفر من upstream
- conntrack race بين طلبات UDP متوازية

## Solution

**conntrack race بين طلبات UDP متوازية** هي الإجابة الصحيحة: تنتج ظاهرة الخمس ثوان من drops بسبب race عند إدخال اتصالات UDP في conntrack. يزيل NodeLocal DNSCache مسار NAT محلياً ويتصل upstream عبر TCP، وهو الحل الهيكلي الموصى به.
