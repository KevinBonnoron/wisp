# syntax=docker/dockerfile:1

FROM ghcr.io/linuxserver/baseimage-selkies:ubunturesolute

ARG BUILD_DATE
ARG VERSION
ARG RECOMPLAUNCHER_VERSION=0.95.0-beta.2
ARG RECOMPLAUNCHER_SHA256=c4820fe7f49ab39c790928e0471a4ef90053155a0820bbe84ab8a9f7ded88705
LABEL build_version="wisp version:- ${VERSION} Build-date:- ${BUILD_DATE}"
LABEL org.opencontainers.image.source="https://github.com/KevinBonnoron/wisp"

ENV TITLE=RecompLauncher \
    PIXELFLUX_WAYLAND=true

RUN \
  curl -fSLo /tmp/recomplauncher.deb \
    "https://github.com/elripalda/RecompLauncher/releases/download/v${RECOMPLAUNCHER_VERSION}/RecompLauncher_${RECOMPLAUNCHER_VERSION}_amd64.deb" && \
  echo "${RECOMPLAUNCHER_SHA256}  /tmp/recomplauncher.deb" | sha256sum -c - && \
  apt-get update && \
  apt-get install -y --no-install-recommends \
    /tmp/recomplauncher.deb \
    inotify-tools \
    jq \
    libopenal1 \
    libsdl2-2.0-0 \
    libsdl3-0 \
    xdg-utils && \
  apt-get clean && \
  rm -rf \
    /config/.cache \
    /var/lib/apt/lists/* \
    /var/tmp/* \
    /tmp/*

COPY recomplauncher/root/ /

RUN cp /defaults/autostart /defaults/autostart_wayland && \
  chmod +x /defaults/autostart /defaults/autostart_wayland /usr/local/bin/wisp-recomplauncher /usr/local/bin/wisp-sync-library && \
  mv /usr/bin/recomplauncher /usr/bin/recomplauncher.real && \
  ln -s /usr/local/bin/wisp-recomplauncher /usr/bin/recomplauncher

EXPOSE 3001
VOLUME /config
