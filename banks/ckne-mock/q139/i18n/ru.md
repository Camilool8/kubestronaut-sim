<!-- options-digest: 545e7f70342c -->

## Question

При отладке `kubectl port-forward svc/my-api 8080:80` работает, но production-pod не могут вызвать тот же Service. Почему port-forward НЕ проверяет реальный сетевой путь?

## Options

- Он туннелирует к ОДНОМУ pod через apiserver
- Production всегда использует другой кластер и image
- port-forward использует UDP
- port-forward просто медленнее

## Solution

**Он туннелирует к ОДНОМУ pod через apiserver** — правильный ответ: Туннель port-forward идёт через API server к одному pod и обходит datapath Service. Он может работать при сломанном DNS, блокирующей policy и неработающем kube-proxy. Реальный путь нужно проверять изнутри другого pod.
