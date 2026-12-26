# syntax=docker/dockerfile:1

FROM lscr.io/linuxserver/pcsx2:latest

ARG BUILD_DATE
ARG VERSION
LABEL build_version="wisp version:- ${VERSION} Build-date:- ${BUILD_DATE}"
LABEL org.opencontainers.image.source="https://github.com/KevinBonnoron/wisp"

# Other consoles use .iso too, so only the ps2 folder is scanned.
ENV TITLE=PCSX2 \
    PIXELFLUX_WAYLAND=true \
    WISP_ROMS_DIR=/roms/ps2

# Ubuntu's package leaves out the fixes PCSX2 applies to games.
RUN curl -fSLo /usr/share/PCSX2/resources/patches.zip \
    https://github.com/PCSX2/pcsx2_patches/releases/latest/download/patches.zip && \
  apt-get update && \
  apt-get install -y --no-install-recommends jq rhash && \
  apt-get clean && \
  rm -rf /var/lib/apt/lists/* /var/tmp/* /tmp/*

COPY shared/emulators/wisp-generate-library /usr/local/bin/wisp-generate-library
COPY pcsx2/root/ /

RUN cp /defaults/autostart /defaults/autostart_wayland && \
  chmod +x /usr/local/bin/wisp-generate-library /usr/local/bin/wisp-pcsx2 /defaults/autostart /defaults/autostart_wayland
