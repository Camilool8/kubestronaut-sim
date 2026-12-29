<!-- options-digest: 5b6697f94a6c -->

## Question

Quel avantage à définir targetPort avec un NOM (ex. targetPort: http) plutôt qu'un numéro ?

## Options

- C'est plus rapide
- Chaque pod peut le mapper à son port
- Ça évite les conflits avec NodePort
- Les noms de ports sont obligatoires dans la Gateway API

## Solution

**Chaque pod peut le mapper à son port** est la bonne réponse : Avec `targetPort: http`, chaque pod définit `ports[].name: http` avec le numéro qu'il veut (8080, 3000…). Le Service résout par pod — utile lors de migrations et rolling updates qui changent le port applicatif.
