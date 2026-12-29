<!-- options-digest: a63039b7d450 -->

## Question

En una regla from, ¿cuál es la diferencia entre namespaceSelector: {} y omitir namespaceSelector?

## Options

- El selector vacío coincide con TODOS los namespaces
- El selector vacío no coincide con ningún namespace (conjunto vacío)
- El selector vacío es una sintaxis inválida rechazada en admission
- No existe diferencia

## Solution

**El selector vacío coincide con TODOS los namespaces** es la respuesta correcta: En los selectors de Kubernetes, vacío = seleccionar todo. `namespaceSelector: {}` abre a todo el cluster, lo contrario de la intuición "vacío = nada". Es una de las trampas más frecuentes en exámenes.
