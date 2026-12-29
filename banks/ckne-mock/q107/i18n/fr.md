<!-- options-digest: 5ba274bad91b -->

## Question

Qu'ajoute ClusterNetworkPolicy par rapport à la NetworkPolicy traditionnelle ?

## Options

- Seulement un pare-feu pour Internet
- Elle remplace le RBAC pour le trafic réseau
- Portée cluster, priorité et Deny/Pass
- Rien, c'est juste un renommage de la NetworkPolicy

## Solution

**Portée cluster, priorité et Deny/Pass** est la bonne réponse : Le tier Admin donne aux admins des garde-fous non contournables (ex. « jamais d'egress vers les métadonnées cloud »), évalués AVANT les NetworkPolicies des utilisateurs ; le tier Baseline définit le défaut du cluster quand aucune NetworkPolicy ne sélectionne le pod. Ordre : Admin → NetworkPolicy → Baseline. Ses règles prennent les actions `Accept`, `Deny` et `Pass`. Elle remplace les anciennes AdminNetworkPolicy et BaselineAdminNetworkPolicy.
