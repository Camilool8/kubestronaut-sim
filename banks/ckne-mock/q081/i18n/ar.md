<!-- options-digest: 766bb16132bf -->

## Question

ماذا يفعل الحقل internalTrafficPolicy: Local في Service؟

## Options

- يحجب كل حركة قادمة من خارج الكلاستر
- يستبدل CoreDNS
- يوجه فقط إلى endpoints على عقدة العميل
- يفعل mTLS داخلياً

## Solution

**يوجه فقط إلى endpoints على عقدة العميل** هي الإجابة الصحيحة: هو النظير الداخلي لـ externalTrafficPolicy. يفيد مع daemons لكل عقدة، مثل log agent أو node-local cache، بحيث يتصل كل pod بالنسخة الموجودة على عقدته ويقلل القفزات والـ latency.
