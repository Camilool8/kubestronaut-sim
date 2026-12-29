<!-- options-digest: 345e409cfe0d -->

## Question

¿Cuál es la prueba más rápida para validar al mismo tiempo DNS y la conectividad básica de un cluster nuevo?

## Options

- ping 8.8.8.8 desde su máquina
- kubectl get nodes -o wide comprobando INTERNAL-IP y versión
- nslookup del Service kubernetes desde un pod
- kubectl top pods --containers en todo kube-system

## Solution

**nslookup del Service kubernetes desde un pod** es la respuesta correcta: El one-liner `kubectl run test --rm -it --image=busybox:1.36 -- nslookup kubernetes.default.svc.cluster.local` crea un pod, resuelve `kubernetes.default.svc.cluster.local` —probando resolv.conf, CoreDNS y el Service kube-dns— y elimina el pod al salir. Los fallos aquí apuntan directamente al subsistema DNS/CNI.
