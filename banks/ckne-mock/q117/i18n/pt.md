<!-- options-digest: 12636ca9bea6 -->

## Question

Com criptografia WireGuard node-to-node habilitada no CNI, o tráfego entre dois pods no MESMO nó é criptografado?

## Options

- Não: apenas o tráfego entre nós
- Sim, sempre
- Somente para UDP
- Somente se os pods forem de namespaces diferentes

## Solution

**Não: apenas o tráfego entre nós** é a resposta correta: O objetivo é proteger o tráfego "no fio" contra interceptação na rede. Pacotes entre pods do mesmo nó trafegam apenas pela memória/bridge local. Se o requisito é cifrar e autenticar TODO salto lógico, combine com mTLS de mesh.
