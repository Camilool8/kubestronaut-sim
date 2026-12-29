<!-- options-digest: db1ce0e8f19e -->

## Question

Что сопоставляет HTTPRoute, объявленный вообще БЕЗ matches?

## Options

- Ничего — matches обязателен
- Весь трафик, как PathPrefix /
- Только GET /
- Только HTTPS

## Solution

**Весь трафик, как PathPrefix /** — правильный ответ: Без явных matches предполагается `PathPrefix /`. Вместе с правилами приоритета, где более специфичный route выигрывает, неверно размещённый catch-all часто объясняет неожиданный выбор route.
