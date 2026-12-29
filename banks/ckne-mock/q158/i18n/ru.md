<!-- options-digest: a63039b7d450 -->

## Question

В правиле from чем отличается namespaceSelector: {} от отсутствия namespaceSelector?

## Options

- Пустой selector выбирает ВСЕ namespaces
- Пустой selector не выбирает ни одного namespace
- Пустой selector недопустим
- Ничем

## Solution

**Пустой selector выбирает ВСЕ namespaces** — правильный ответ: В Kubernetes пустой selector означает «выбрать всё». Поэтому `namespaceSelector: {}` открывает доступ из всего кластера — противоположно интуиции «пусто значит ничего».
