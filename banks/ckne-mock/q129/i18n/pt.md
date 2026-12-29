<!-- options-digest: 968116eeddb2 -->

## Question

O kube-proxy roda em modo iptables. Você faz ping para o ClusterIP de um Service e não há resposta, mas curl na porta do Service funciona perfeitamente. Por quê?

## Options

- ICMP exige NodePort
- O Service está quebrado e o curl usa cache
- O VIP só existe como regras DNAT
- O firewall bloqueia curl

## Solution

**O VIP só existe como regras DNAT** é a resposta correta: Pegadinha de troubleshooting: neste modo o VIP não está atribuído a nenhuma interface; as regras de iptables apenas traduzem `VIP:porta`. No modo IPVS o VIP fica em uma interface dummy, então pode responder. Teste Services com `nc -zv`/`curl`, nunca com ping.
