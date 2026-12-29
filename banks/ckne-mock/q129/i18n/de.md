<!-- options-digest: 95d57df659d8 -->

## Question

kube-proxy läuft im iptables-Modus. Sie pingen den ClusterIP eines Service ohne Antwort, aber curl auf den Service-Port funktioniert perfekt. Warum?

## Options

- ICMP verlangt NodePort
- Der Service ist kaputt und curl nutzt einen Cache
- VIPs sind DNAT-Regeln, ohne Interface, das ICMP beantwortet
- Die Firewall blockiert curl

## Solution

**VIPs sind DNAT-Regeln, ohne Interface, das ICMP beantwortet** ist die richtige Antwort: Troubleshooting-Falle: In diesem Modus hängt der VIP an keinem Interface; die iptables-Regeln übersetzen nur `VIP:port`. Im IPVS-Modus liegt der VIP auf einem Dummy-Interface und kann daher antworten. Services mit `nc -zv`/`curl` testen, nie mit ping.
