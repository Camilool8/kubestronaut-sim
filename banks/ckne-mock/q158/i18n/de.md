<!-- options-digest: a63039b7d450 -->

## Question

Was ist in einer from-Regel der Unterschied zwischen namespaceSelector: {} und dem Weglassen des namespaceSelectors?

## Options

- Der leere Selector matcht ALLE Namespaces
- Der leere Selector matcht keinen Namespace (leere Menge)
- Der leere Selector ist ungültige Syntax und wird bei der Admission abgelehnt
- Kein Unterschied

## Solution

**Der leere Selector matcht ALLE Namespaces** ist die richtige Antwort: Bei Kubernetes-Selektoren gilt: leer = alles selektieren. `namespaceSelector: {}` öffnet für den ganzen Cluster; nur podSelector (ohne namespaceSelector) beschränkt auf den eigenen Namespace — das Gegenteil der "leer = nichts"-Intuition. Eine der meistgeprüften Fallen.
