# syntax=docker/dockerfile:1

FROM ghcr.io/linuxserver/baseimage-selkies:ubunturesolute

ARG BUILD_DATE
ARG VERSION
ARG NX2_VERSION=1.0.0
ARG NX2_SHA256=086dbb9142e83af5d92cacca7950ad515767b8764ea99ee4f2d18a663c4d8bd5
LABEL build_version="wisp version:- ${VERSION} Build-date:- ${BUILD_DATE}"
LABEL org.opencontainers.image.source="https://github.com/KevinBonnoron/wisp"

ENV TITLE="Eden NX2" \
    EDEN_PROFILE=eden-nx2 \
    PIXELFLUX_WAYLAND=true

RUN curl -fsSL -o /tmp/eden.tar.gz \
    "https://github.com/eden-nx2/eden-nx2/releases/download/v${NX2_VERSION}/eden-linux-x86_64.tar.gz" && \
  echo "${NX2_SHA256}  /tmp/eden.tar.gz" | sha256sum -c - && \
  tar -xzf /tmp/eden.tar.gz -C /opt && \
  rm -f /opt/eden/usr/lib/libudev.so* && \
  ln -s /opt/eden/usr/bin/eden /usr/bin/eden && \
  apt-get update && \
  apt-get install -y --no-install-recommends jq libusb-1.0-0 python3 rhash && \
  apt-get clean && \
  rm -rf /var/lib/apt/lists/* /var/tmp/* /tmp/*

COPY shared/emulators/wisp-generate-library /usr/local/bin/wisp-generate-library
COPY shared/wisp-reconcile /usr/local/bin/wisp-reconcile
COPY shared/eden/root/ /
COPY eden-nx2/root/ /

RUN cp /defaults/autostart_wayland /defaults/autostart && \
  chmod +x /usr/local/bin/eden /usr/local/bin/wisp-generate-library /usr/local/bin/wisp-reconcile \
    /etc/wisp/title-id-extractor /defaults/autostart /defaults/autostart_wayland

EXPOSE 3001
VOLUME /config
