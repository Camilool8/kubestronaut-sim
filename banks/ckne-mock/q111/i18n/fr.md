<!-- options-digest: 35ebc56a22f8 -->

## Question

Pourquoi les certificats de workload des service meshes (SVIDs) ont-ils une vie courte (ex. 24 h) et une rotation automatique ?

## Options

- Pour économiser de l'espace disque sur les nœuds
- Pour forcer un redémarrage quotidien des pods
- Pour limiter la durée d'un certificat volé
- Parce que TLS expire en 24 h selon une norme IETF

## Solution

**Pour limiter la durée d'un certificat volé** est la bonne réponse : Vie courte = exposition courte : un certificat fuité vaut des heures, pas des années, et la révocation (historiquement cassée : CRL/OCSP) devient inutile. istio-agent/SPIRE renouvellent les SVIDs automatiquement avant expiration, sans redémarrer les workloads.
