<!-- options-digest: 8b62a339026a -->

## Question

Wie erlauben Sie Egress eines Pods nur ins Subnetz 203.0.113.0/24, außer zum Host 203.0.113.9?

## Options

- Den Host als Blackhole-Route in /etc/hosts eintragen
- ipBlock unterstützt keine Ausnahmen
- Zwei getrennte Policies: eine Allow und eine Deny
- ipBlock mit einem cidr und einem except-Eintrag

## Solution

**ipBlock mit einem cidr und einem except-Eintrag** ist die richtige Antwort: `ipBlock` akzeptiert `cidr` plus eine `except`-Liste: hier `cidr: 203.0.113.0/24` mit `except: [203.0.113.9/32]`. Merke: Mit irgendeiner Egress-Policy wird alles andere blockiert — auch DNS; zusätzlich Port 53 zu kube-dns erlauben.
