<!-- options-digest: 2dcd4d1d953f -->

## Question

Entre dois pods, o ping (ICMP) funciona, mas conexões TCP na porta 8080 falham. Qual é a causa mais provável?

## Options

- Uma NetworkPolicy L4, ou problema de MTU
- O ICMP está desabilitado no kernel dos dois nós
- O DNS está fora do ar no namespace do pod
- O pod precisa de privilégios root

## Solution

**Uma NetworkPolicy L4, ou problema de MTU** é a resposta correta: ICMP pequeno atravessa caminhos que descartam pacotes grandes (MTU) e pode ser tratado diferente por policies. Teste com `nc -zv`, compare payloads pequenos vs. grandes (`curl` de arquivos maiores trava?) e revise policies L4.
