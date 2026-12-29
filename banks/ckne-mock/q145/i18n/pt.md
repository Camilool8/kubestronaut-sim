<!-- options-digest: db1ce0e8f19e -->

## Question

Um HTTPRoute declarado SEM nenhum matches casa o quê?

## Options

- Nada — matches é obrigatório
- Tudo, como PathPrefix /
- Apenas GET /
- Apenas HTTPS

## Solution

**Tudo, como PathPrefix /** é a resposta correta: Sem matches explícito, assume-se `PathPrefix /`. Combinado com as regras de precedência (mais específico vence), um pega-tudo mal posicionado explica muitos "por que essa rota atendeu?".
