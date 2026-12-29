<!-- options-digest: 97b96e1ea3d0 -->

## Question

O que é roteamento LoRA-aware em gateways de inferência?

## Options

- Usar apenas GPUs NVIDIA
- Preferir réplicas com o adaptador carregado
- Comprimir as respostas
- Balancear pelo hash do prompt entre todas as réplicas

## Solution

**Preferir réplicas com o adaptador carregado** é a resposta correta: Servidores como vLLM expõem quais adaptadores LoRA estão carregados. O Endpoint Picker prioriza réplicas com o adaptador quente — trocar adaptadores custa tempo de GPU e degrada a latência de todos na fila.
