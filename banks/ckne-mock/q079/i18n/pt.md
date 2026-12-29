<!-- options-digest: 77c69b826b8e -->

## Question

Qual filtro do HTTPRoute permite adicionar um header (ex.: X-Env: prod) a todas as requisições encaminhadas ao backend?

## Options

- requestHeaderModifier
- corsPolicy
- urlRewrite
- responseHeaderModifier

## Solution

**requestHeaderModifier** é a resposta correta: O filtro `RequestHeaderModifier` adiciona/define/remove headers no caminho da requisição (já o `ResponseHeaderModifier` altera os headers da resposta que volta ao cliente, não os da requisição enviada ao backend). `URLRewrite` altera hostname/path; `RequestMirror` espelha tráfego para outro backend.
