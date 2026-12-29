<!-- options-digest: 77c69b826b8e -->

## Question

Какой filter HTTPRoute позволяет добавить header, например X-Env: prod, ко всем запросам, отправляемым backend?

## Options

- requestHeaderModifier
- corsPolicy
- urlRewrite
- responseHeaderModifier

## Solution

**requestHeaderModifier** — правильный ответ: Filter `RequestHeaderModifier` добавляет, задаёт или удаляет headers запроса; существует также ResponseHeaderModifier. `URLRewrite` меняет hostname/path, а `RequestMirror` копирует трафик на другой backend.
