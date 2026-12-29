<!-- options-digest: 545e7f70342c -->

## Question

يعمل `kubectl port-forward svc/my-api 8080:80` أثناء debug، لكن pods في production لا تصل إلى Service نفسها. لماذا لا يتحقق port-forward من المسار الحقيقي؟

## Options

- لأنه tunnel إلى pod واحدة عبر apiserver
- لأن production تستخدم cluster أخرى دائماً
- لأنه يستخدم UDP
- لأنه أبطأ فقط

## Solution

**لأنه tunnel إلى pod واحدة عبر apiserver** هي الإجابة الصحيحة: يمر port-forward عبر API server إلى pod واحدة، ويتجاوز DNS وNetworkPolicy وkube-proxy ومسار Service. قد يعمل رغم تعطل أي منها. لاختبار المسار الحقيقي نفذ الطلب من داخل pod أخرى.
