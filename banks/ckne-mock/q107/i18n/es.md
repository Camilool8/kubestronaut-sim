<!-- options-digest: 0fdc07936603 -->

## Question

¿Qué añade ClusterNetworkPolicy en comparación con NetworkPolicy tradicional?

## Options

- Un firewall únicamente para internet
- Sustituye RBAC para el tráfico de red
- Alcance de cluster, prioridad y acciones Accept/Deny/Pass
- Nada; es solo un cambio de nombre de NetworkPolicy

## Solution

**Alcance de cluster, prioridad y acciones Accept/Deny/Pass** es la respuesta correcta: El tier Admin proporciona guardrails administrativos que los usuarios no pueden sobrescribir (por ejemplo, "nunca permitir egress hacia cloud metadata") y el tier Baseline establece el valor predeterminado del cluster cuando ninguna NetworkPolicy selecciona el pod. Orden: Admin → NetworkPolicy → Baseline. Sustituye a las anteriores AdminNetworkPolicy y BaselineAdminNetworkPolicy.
