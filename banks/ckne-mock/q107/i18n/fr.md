<!-- options-digest: 0fdc07936603 -->

## Question

Qu'ajoute ClusterNetworkPolicy par rapport à la NetworkPolicy traditionnelle ?

## Options

- Seulement un pare-feu pour Internet
- Elle remplace le RBAC pour le trafic réseau
- Portée CLUSTER, priorité explicite et actions Accept/Deny/Pass
- Rien, c'est juste un renommage de la NetworkPolicy

## Solution

**Portée CLUSTER, priorité explicite et actions Accept/Deny/Pass** est la bonne réponse : Le tier Admin donne aux admins des garde-fous non contournables (ex. « jamais d'egress vers les métadonnées cloud »), évalués AVANT les NetworkPolicies des utilisateurs ; le tier Baseline définit le défaut du cluster quand aucune NetworkPolicy ne sélectionne le pod. Ordre : Admin → NetworkPolicy → Baseline. Elle remplace les anciennes AdminNetworkPolicy et BaselineAdminNetworkPolicy.
