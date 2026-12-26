# syntax=docker/dockerfile:1
#
# Release image — expects pre-built wisp binaries in the build context:
#   bin/wisp-linux-amd64
#   bin/wisp-linux-arm64
#
# For a self-contained from-source build, use Dockerfile.dev instead.

FROM alpine:3.23

ARG TARGETARCH

RUN apk add --no-cache su-exec shadow ca-certificates tzdata

WORKDIR /app

COPY bin/wisp-linux-${TARGETARCH} /usr/local/bin/wisp
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/wisp /usr/local/bin/entrypoint.sh

ENV PB_DATA_DIR=/app/pb_data \
    DATA_ROOT=/data \
    PUID=1000 \
    PGID=1000

VOLUME ["/app/pb_data"]
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["/usr/local/bin/wisp"]
