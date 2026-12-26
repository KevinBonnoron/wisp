# Docker

Wisp is one container that starts others. It holds the web client, the API and
the database, and asks Docker for a container each time someone opens an app.

```
             ┌──────────────── your server ────────────────┐
             │                                             │
             │  ┌───────────────┐        ┌──────────────┐  │
 browser ────┼─►│ wisp    :8080 │───────►│ app of Alex  │  │
             │  │               │        └──────────────┘  │
             │  │ web client    │        ┌──────────────┐  │
             │  │ API, database │───────►│ app of Sam   │  │
             │  └───────┬───────┘        └──────────────┘  │
             │          │ starts and stops them            │
             │          ▼                                  │
             │       Docker                                │
             └─────────────────────────────────────────────┘
```

Browsers only talk to Wisp, which passes the stream along. You publish one port.

::: warning
Wisp needs `/var/run/docker.sock` to start apps, and that socket gives full
control of the machine. Keep Wisp up to date, and close sign-ups if it is
reachable from the internet.
:::

## Volumes

| Mount | What is in it |
|---|---|
| `/app/pb_data` | Accounts, installed apps, avatars. Small, and the one to back up first |
| `/data` | Settings, saves and shared files of the apps. Can grow large |
| `/var/run/docker.sock` | How Wisp talks to Docker |

## Behind a reverse proxy

Forward everything to Wisp's port, let WebSocket connections through, and set
`PUBLIC_BASE_URL` to the public address. With Caddy, this is enough:

```
wisp.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

HTTPS is worth having even at home: browsers only allow the microphone, the
clipboard and hardware video decoding on a secure address, `localhost` aside.

For a name that only exists at home, add `tls internal`: Caddy then signs the
certificate itself. Every device has to trust Caddy once. Export its root
certificate, then import it as a certificate authority in the browser or the
system of each device:

```bash
docker exec caddy cat /data/caddy/pki/authorities/local/root.crt > caddy-root.crt
```

Accepting the browser's warning is not enough: Caddy renews the certificate
several times a day, and the exception stops working each time.

## A relay to play away from home

On a lossy connection, WebSocket can stall while lost packets are retransmitted.
A TURN relay gives WebRTC another path over UDP. The relay needs a public address,
for example the server that runs your tunnel
(Pangolin, WireGuard…). Your own server only connects out to it: no port to open at home.

On that public server, put a secret in `.env`:

```bash
echo "TURN_SECRET=$(openssl rand -hex 32)" > .env
```

Then start [coturn](https://github.com/coturn/coturn), with the public address of the
server in place of `203.0.113.5`:

```yaml
services:
  coturn:
    image: coturn/coturn:latest
    restart: unless-stopped
    ports:
      - 3478:3478/udp
      - 3478:3478/tcp
      - 65500-65535:65500-65535/udp
    command:
      - -n
      - --log-file=stdout
      - --listening-port=3478
      - --realm=example.com
      - --external-ip=203.0.113.5
      - --min-port=65500
      - --max-port=65535
      - --use-auth-secret
      - --static-auth-secret=${TURN_SECRET}
      - --fingerprint
      - --no-multicast-peers
      - --no-tcp-relay
      # Keeps the relay away from the private networks of the server
      - --denied-peer-ip=0.0.0.0-0.255.255.255
      - --denied-peer-ip=10.0.0.0-10.255.255.255
      - --denied-peer-ip=100.64.0.0-100.127.255.255
      - --denied-peer-ip=127.0.0.0-127.255.255.255
      - --denied-peer-ip=169.254.0.0-169.254.255.255
      - --denied-peer-ip=172.16.0.0-172.31.255.255
      - --denied-peer-ip=192.168.0.0-192.168.255.255
```

Open those ports in the firewall of the public server. Then tell Wisp about the relay,
with the same secret, and restart it:

```yaml
environment:
  SELKIES_TURN_HOST: 203.0.113.5
  SELKIES_TURN_PORT: 3478
  SELKIES_TURN_SHARED_SECRET: ${TURN_SECRET}
  SELKIES_STUN_HOST: 203.0.113.5
  SELKIES_STUN_PORT: 3478
```

To try the relay, choose **Display → Connection → WebRTC**. If the picture never
appears, check that the relay ports (`65500-65535`, UDP) are open. To let
**Automatic** use WebRTC when the path to Wisp is slow, set `SELKIES_MODE: webrtc`
on the Wisp server.

## Update

```bash
docker compose pull
docker compose up -d
```

The database is migrated when Wisp starts, and running sessions are stopped.
Pages that are still open offer to switch to the new version.
Then update the apps from their **⋮** menu.

| Tag | What it points at |
|---|---|
| `latest` | The last build of the `main` branch |
| `sha-…` | One given build, to pin a version or go back to it |

The [package page](https://github.com/KevinBonnoron/wisp/pkgs/container/wisp)
lists them. Wisp is built for `amd64` and `arm64`; the images of its own catalog
are built for `amd64` only.

## Back up

Stop Wisp, then copy both folders:

```bash
docker compose stop
tar czf wisp-backup.tar.gz pb_data data
docker compose start
```

Do it before an update too: an older Wisp cannot always read a newer database.

## Build it yourself

From a clone of the repository:

```bash
docker compose up --build
```
