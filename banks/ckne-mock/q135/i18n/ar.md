<!-- options-digest: e3210407594b -->

## Question

يظهر kubectl exec أن eth0 داخل pod لديها IP صحيح، لكن لا تدخل أو تخرج أي حركة: داخل pod يظهر `ip link` أن eth0 بحالة LOWERLAYERDOWN. ماذا يعني ذلك؟

## Options

- LOWERLAYERDOWN حالة طبيعية
- يحتاج pod إلى CPU أكثر
- DNS مضبوط خطأ
- المشكلة في الطرف الآخر لزوج veth على المضيف

## Solution

**المشكلة في الطرف الآخر لزوج veth على المضيف** هي الإجابة الصحيحة: زوج veth مثل كابل بطرفين. إذا سقط طرف المضيف يفقد طرف pod الطبقة السفلى. تشير `LOWERLAYERDOWN` إلى مشكلة على المضيف لا داخل pod. تحقق من bridge ومن CNI على العقدة.
