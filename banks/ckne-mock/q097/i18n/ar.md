<!-- options-digest: e764116526cf -->

## Question

تريد تعريض قاعدة PostgreSQL على TCP/5432 عبر Gateway مع توجيه L4. أي مورد في Gateway API تستخدم؟

## Options

- TCPRoute
- UDPRoute
- HTTPRoute مع path باسم /postgres
- GRPCRoute

## Solution

**TCPRoute** هي الإجابة الصحيحة: يوجه `TCPRoute`، المربوط بـ TCP listener على Gateway، اتصالات TCP العامة إلى backendRefs دون semantics خاصة بـ HTTP. توجد أيضاً UDPRoute وTLSRoute وGRPCRoute للبروتوكولات المناسبة.
