<!-- options-digest: 45d9c7f9b4d2 -->

## Question

Em uma topologia Istio multi-cluster com redes distintas (sem conectividade direta pod-a-pod), qual componente permite o tráfego de serviço atravessar entre os clusters?

## Options

- Um NodePort por serviço aberto em todos os clusters
- Um east-west gateway dedicado
- kubectl port-forward permanente
- VPN nos laptops dos desenvolvedores

## Solution

**Um east-west gateway dedicado** é a resposta correta: Quando os pods de clusters diferentes não se alcançam diretamente, o Istio roteia o tráfego cross-cluster através de east-west gateways (LoadBalancer dedicado), mantendo mTLS e descoberta unificada de endpoints entre as redes.
