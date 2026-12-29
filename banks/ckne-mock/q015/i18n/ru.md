<!-- options-digest: d0d78cabbd42 -->

## Question

Что возвращает DNS при запросе headless Service (clusterIP: None) с selector?

## Options

- CNAME-запись на kube-apiserver
- ClusterIP Service
- Всегда NXDOMAIN
- A/AAAA-записи готовых pod

## Solution

**A/AAAA-записи готовых pod** — правильный ответ: У headless Services нет VIP: CoreDNS отвечает IP-адресами готовых pods, соответствующих selector. В StatefulSets каждый pod также получает стабильную запись `pod.service.ns.svc.cluster.local`, что важно для баз данных и обнаружения по идентичности.
