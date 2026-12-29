<!-- options-digest: 97b96e1ea3d0 -->

## Question

Qu'est-ce que le routage « LoRA-aware » dans les gateways d'inférence ?

## Options

- N'utiliser que des GPU NVIDIA
- Préférer les répliques avec l'adaptateur chargé
- Compresser les réponses
- Balancer par hash du prompt sur toutes les répliques

## Solution

**Préférer les répliques avec l'adaptateur chargé** est la bonne réponse : Des serveurs comme vLLM exposent quels adaptateurs LoRA sont chargés. L'Endpoint Picker privilégie les répliques avec l'adaptateur « chaud » — un swap d'adaptateur coûte du temps GPU et dégrade la latence de toute la file.
