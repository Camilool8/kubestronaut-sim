<!-- options-digest: 5b6697f94a6c -->

## Question

Какое преимущество даёт указание targetPort по ИМЕНИ, например targetPort: http, вместо номера?

## Options

- Это быстрее
- Каждый pod задаёт под ним свой порт
- Это предотвращает конфликты с NodePort
- Имена портов обязательны в Gateway API

## Solution

**Каждый pod задаёт под ним свой порт** — правильный ответ: При `targetPort: http` каждый pod задаёт `ports[].name: http` с любым номером, например 8080 или 3000. Service разрешает его отдельно для каждого pod, что удобно при migrations и rolling updates со сменой порта приложения.
