<!-- options-digest: 9aa269be219a -->

## Question

Quelle est la différence entre ces deux règles d'ingress ?

```
(A) - from: [{namespaceSelector: X}, {podSelector: Y}]
(B) - from: [{namespaceSelector: X, podSelector: Y}]
```

## Options

- (B) est syntaxiquement invalide et rejetée par l'apiserver
- Elles sont identiques
- (A) est un OU entre les deux ; (B) est un ET
- (A) ne s'applique qu'à l'egress ; (B) qu'à l'ingress

## Solution

**(A) est un OU entre les deux ; (B) est un ET** est la bonne réponse : Des éléments séparés dans la liste `from` sont des alternatives (OU) ; des champs combinés dans le même élément sont des conditions conjointes (ET), donc (B) ne sélectionne que les pods Y dans les namespaces X. Un tiret de plus change complètement le périmètre d'accès.
