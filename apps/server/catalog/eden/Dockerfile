# syntax=docker/dockerfile:1

FROM lscr.io/linuxserver/eden:latest

ARG BUILD_DATE
ARG VERSION
LABEL build_version="wisp version:- ${VERSION} Build-date:- ${BUILD_DATE}"
LABEL org.opencontainers.image.source="https://github.com/KevinBonnoron/wisp"

ENV TITLE=Eden

RUN apt-get update && \
  apt-get install -y --no-install-recommends jq python3 rhash && \
  apt-get clean && \
  rm -rf /var/lib/apt/lists/* /var/tmp/* /tmp/*

COPY shared/emulators/wisp-generate-library /usr/local/bin/wisp-generate-library
COPY shared/wisp-reconcile /usr/local/bin/wisp-reconcile
COPY shared/eden/root/ /

RUN cp /defaults/autostart_wayland /defaults/autostart && \
  chmod +x \
    /usr/local/bin/eden \
    /defaults/autostart \
    /usr/local/bin/wisp-generate-library \
    /usr/local/bin/wisp-reconcile \
    /etc/wisp/title-id-extractor \
    /defaults/autostart_wayland
