<!-- options-digest: d0d78cabbd42 -->

## Question

¿Qué devuelve DNS al consultar un Service headless (clusterIP: None) con un selector?

## Options

- Un registro CNAME hacia kube-apiserver
- El ClusterIP del Service
- Siempre NXDOMAIN
- Registros A/AAAA de los pods ready

## Solution

**Registros A/AAAA de los pods ready** es la respuesta correcta: Los Services headless no tienen VIP: CoreDNS responde con las IP de los pods ready que coinciden con el selector. En StatefulSets, cada pod también obtiene un registro estable `pod.service.ns.svc.cluster.local`, esencial para bases de datos y descubrimiento basado en identidad.
