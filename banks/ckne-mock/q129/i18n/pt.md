<!-- options-digest: 95d57df659d8 -->

## Question

O kube-proxy roda em modo iptables. Você faz ping para o ClusterIP de um Service e não há resposta, mas curl na porta do Service funciona perfeitamente. Por quê?

## Options

- ICMP exige NodePort
- O Service está quebrado e o curl usa cache
- VIPs são regras DNAT, sem interface para responder ICMP
- O firewall bloqueia curl

## Solution

**VIPs são regras DNAT, sem interface para responder ICMP** é a resposta correta: Pegadinha de troubleshooting: neste modo o VIP não está atribuído a nenhuma interface; as regras de iptables apenas traduzem `VIP:porta`. No modo IPVS o VIP fica em uma interface dummy, então pode responder. Teste Services com `nc -zv`/`curl`, nunca com ping.
