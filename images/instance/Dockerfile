FROM debian:13-slim
ARG KUBECTL_VERSION=v1.37.1
ARG HELM_VERSION=v3.22.0
ARG YQ_VERSION=v4.45.1
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssh-server curl ca-certificates vim nano jq less bash-completion procps \
      sudo podman fuse-overlayfs uidmap nftables \
    && rm -rf /var/lib/apt/lists/*
# Every download goes through fetch.sh, which checks it against checksums.txt.
COPY fetch.sh checksums.txt /opt/fetch/
RUN sed -i 's/\r$//' /opt/fetch/* && chmod +x /opt/fetch/fetch.sh
RUN ARCH=$(dpkg --print-architecture) \
    && /opt/fetch/fetch.sh "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${ARCH}/kubectl" /usr/local/bin/kubectl \
    && /opt/fetch/fetch.sh "https://get.helm.sh/helm-${HELM_VERSION}-linux-${ARCH}.tar.gz" /tmp/helm.tar.gz \
    && tar xzf /tmp/helm.tar.gz -C /tmp && rm /tmp/helm.tar.gz \
    && mv /tmp/linux-${ARCH}/helm /usr/local/bin/helm \
    && /opt/fetch/fetch.sh "https://github.com/mikefarah/yq/releases/download/${YQ_VERSION}/yq_linux_${ARCH}" /usr/local/bin/yq \
    && chmod +x /usr/local/bin/kubectl /usr/local/bin/helm /usr/local/bin/yq

COPY registries.conf /etc/containers/registries.conf
COPY storage.conf /etc/containers/storage.conf
COPY containers.conf /etc/containers/containers.conf

ENV BUILDAH_ISOLATION=chroot
RUN echo 'BUILDAH_ISOLATION=chroot' >> /etc/environment \
    && echo 'Defaults env_keep += "BUILDAH_ISOLATION"' > /etc/sudoers.d/buildah \
    && chmod 0440 /etc/sudoers.d/buildah

COPY vimrc.local /etc/vim/vimrc.local

RUN useradd -m -s /bin/bash candidate && echo 'candidate:candidate' | chpasswd \
    && echo 'candidate ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/candidate \
    && chmod 0440 /etc/sudoers.d/candidate \
    && mkdir -p /opt/course /run/sshd /var/lib/containers && chown candidate:candidate /opt/course \
    && printf 'alias k=kubectl\nsource <(kubectl completion bash)\ncomplete -o default -F __start_kubectl k\n' >> /home/candidate/.bashrc
# What the entrypoint puts back for a new attempt.
RUN mkdir -p /usr/share/sim/clean && cp -a --parents /home/candidate /root /usr/share/sim/clean/
COPY entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
EXPOSE 22
ENTRYPOINT ["/entrypoint.sh"]
