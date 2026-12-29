<!-- options-digest: 645fa61f16e6 -->

## Question

Welche API standardisiert Service-Discovery über mehrere Cluster (Multi-Cluster Services), und welche DNS-Domain nutzt sie?

## Options

- ExternalDNS, mit external.local
- Die API ClusterFederation v1, mit federated.local
- ServiceExport/ServiceImport, mit clusterset.local
- Geteilter NodePort, mit nodes.local

## Solution

**ServiceExport/ServiceImport, mit clusterset.local** ist die richtige Antwort: In der MCS API erzeugt der Export eines Service per `ServiceExport` in den anderen Clustern einen `ServiceImport`, auflösbar als `svc.ns.svc.clusterset.local`. Implementierungen: Cilium Cluster Mesh, Submariner, GKE MCS.
