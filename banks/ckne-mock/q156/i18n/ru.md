<!-- options-digest: c13130cee87e -->

## Question

Pod с hostNetwork: true достигает pod, защищённых NetworkPolicy, которая разрешает только определённые podSelector, и доступ РАБОТАЕТ. Почему?

## Options

- hostNetwork включает административный сетевой режим
- У NetworkPolicy есть известная ошибка с TCP keepalive
- Policy охватывает только TCP, а доступ идёт по UDP
- Его трафик идёт с IP УЗЛА

## Solution

**Его трафик идёт с IP УЗЛА** — правильный ответ: Для сети hostNetwork-pod фактически является узлом. Многие CNI обрабатывают IP узлов особо, в том числе чтобы пропускать kubelet probes. Поэтому policy на основе pod-идентичности может ограничивать такой трафик не так, как ожидается.
