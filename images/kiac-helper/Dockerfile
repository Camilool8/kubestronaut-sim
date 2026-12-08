FROM alpine:3.21
ARG KUBECTL_VERSION=v1.37.1
ARG HELM_VERSION=v3.22.0
ARG CALICO_VERSION=v3.33.0
ARG INGRESS_NGINX_VERSION=controller-v1.15.1
ARG NGF_VERSION=2.6.7
ARG NGF_IMAGE=ghcr.io/nginx/nginx-gateway-fabric:2.6.7@sha256:1b5f8131482557bbcdcca9ad05984b4465bd6cc59db719e18bb26dad169cc30b
ARG NGF_NGINX_IMAGE=ghcr.io/nginx/nginx-gateway-fabric/nginx:2.6.7@sha256:65214232cf226e57195dbf49eb3d77e8d6e230c878448992cfcb43dfcd320ba
ARG GATEWAY_API_VERSION=v1.5.1
ARG KUBE_UPGRADE_VERSION=v1.37.1
ARG ETCD_VERSION=v3.7.2
ARG NODE_IMAGE=kindest/node:v1.37.0
ARG AUX_NODE_IMAGE=kindest/node:v1.36.4

RUN apk add --no-cache bash curl jq yq-go openssh-client openssl socat python3 busybox-extras ca-certificates

RUN ARCH=$(uname -m); case "$ARCH" in x86_64) ARCH=amd64 ;; aarch64) ARCH=arm64 ;; esac \
    && mkdir -p /opt/sim/pkg \
    && curl -fsSL -o /usr/local/bin/kubectl "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH}/kubectl" \
    && curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-${ARCH}.tar.gz" | tar xz -C /tmp \
    && mv /tmp/linux-${ARCH}/helm /usr/local/bin/helm \
    && chmod +x /usr/local/bin/kubectl /usr/local/bin/helm \
    && for b in kubeadm kubelet kubectl; do \
         curl -fsSL -o "/opt/sim/pkg/$b" "https://dl.k8s.io/release/${KUBE_UPGRADE_VERSION}/bin/linux/${ARCH}/$b"; \
         chmod +x "/opt/sim/pkg/$b"; \
       done \
    && curl -fsSL "https://github.com/etcd-io/etcd/releases/download/${ETCD_VERSION}/etcd-${ETCD_VERSION}-linux-${ARCH}.tar.gz" \
       | tar xz -C /tmp \
    && mv "/tmp/etcd-${ETCD_VERSION}-linux-${ARCH}/etcdctl" "/tmp/etcd-${ETCD_VERSION}-linux-${ARCH}/etcdutl" /opt/sim/pkg/ \
    && chmod +x /opt/sim/pkg/etcdctl /opt/sim/pkg/etcdutl \
    && rm -rf /tmp/etcd-* /tmp/linux-*

RUN printf '%s' "${NODE_IMAGE}" > /opt/sim/node-image \
    && printf '%s' "${AUX_NODE_IMAGE}" > /opt/sim/aux-node-image \
    && printf '%s\n%s\n' "${NGF_IMAGE}" "${NGF_NGINX_IMAGE}" > /opt/sim/gateway-images.txt \
    && printf 'registry.k8s.io/kube-apiserver:%s\nregistry.k8s.io/kube-controller-manager:%s\nregistry.k8s.io/kube-scheduler:%s\nregistry.k8s.io/kube-proxy:%s\n' \
       "${KUBE_UPGRADE_VERSION}" "${KUBE_UPGRADE_VERSION}" "${KUBE_UPGRADE_VERSION}" "${KUBE_UPGRADE_VERSION}" \
       > /opt/sim/upgrade-images.txt

RUN curl -fsSL -o /opt/sim/calico.yaml \
      "https://raw.githubusercontent.com/projectcalico/calico/${CALICO_VERSION}/manifests/calico.yaml" \
    && sed -i \
        -e 's|^\( *\)# - name: CALICO_IPV4POOL_CIDR|\1- name: CALICO_IPV4POOL_CIDR|' \
        -e 's|^\( *\)#   value: "192.168.0.0/16"|\1  value: "10.244.0.0/16"|' \
        /opt/sim/calico.yaml \
    && grep -q '^ *- name: CALICO_IPV4POOL_CIDR' /opt/sim/calico.yaml \
    && grep -q '^ *value: "10.244.0.0/16"' /opt/sim/calico.yaml

RUN curl -fsSL -o /opt/sim/ingress-nginx.yaml \
      "https://raw.githubusercontent.com/kubernetes/ingress-nginx/${INGRESS_NGINX_VERSION}/deploy/static/provider/kind/deploy.yaml" \
    && yq -i '(select(.kind == "Deployment" and .metadata.name == "ingress-nginx-controller") | .spec.template.spec.nodeSelector."ingress-ready") = "true"' \
        /opt/sim/ingress-nginx.yaml \
    && sed -i 's|@sha256:[0-9a-f]\{64\}||g' /opt/sim/ingress-nginx.yaml

RUN curl -fsSL -o /opt/sim/gateway-api-crds.yaml \
      "https://github.com/kubernetes-sigs/gateway-api/releases/download/${GATEWAY_API_VERSION}/standard-install.yaml" \
    && curl -fsSL -o /opt/sim/ngf-crds.yaml \
      "https://raw.githubusercontent.com/nginx/nginx-gateway-fabric/v${NGF_VERSION}/deploy/crds.yaml" \
    && curl -fsSL -o /opt/sim/ngf.yaml \
      "https://raw.githubusercontent.com/nginx/nginx-gateway-fabric/v${NGF_VERSION}/deploy/default/deploy.yaml" \
    && yq -i '(select(.kind == "GatewayClass" and .metadata.name == "nginx") | .metadata.name) = "sim"' /opt/sim/ngf.yaml \
    && sed -i 's|--gatewayclass=nginx|--gatewayclass=sim|' /opt/sim/ngf.yaml \
    && yq -i '(select(.kind == "NginxProxy") | .spec.kubernetes.service.type) = "ClusterIP"' /opt/sim/ngf.yaml \
    && yq -i 'del(select(.kind == "NginxProxy") | .spec.kubernetes.service.externalTrafficPolicy)' /opt/sim/ngf.yaml

COPY preload.txt phase.sh /opt/sim/
COPY dns.py /opt/sim/dns.py
COPY shim.py /opt/sim/shim.py
COPY start.sh /start.sh
RUN sed -i 's/\r$//' /start.sh /opt/sim/phase.sh /opt/sim/preload.txt \
    && chmod +x /start.sh /opt/sim/dns.py /opt/sim/shim.py \
    && ln -sf /opt/sim/shim.py /usr/local/bin/kind \
    && ln -sf /opt/sim/shim.py /usr/local/bin/docker

ENV KUBECONFIG=/shared/kubeconfig

ENTRYPOINT ["/start.sh"]
