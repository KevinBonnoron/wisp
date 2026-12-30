# Configuration

Wisp is configured with environment variables. The installer writes the common
ones to `.env`. The others go under `environment:` in `docker-compose.yml`. Apply
a change with:

```bash
docker compose up -d
```

Restarting Wisp stops the running sessions.

## The basics

These are in `.env`:

| Variable | Default | What it is |
|---|---|---|
| `WISP_IMAGE` | `ghcr.io/kevinbonnoron/wisp:latest` | The version of Wisp to run |
| `PORT` | `8080` | Port on the machine |
| `TZ` | The machine's | Timezone of Wisp and its apps |
| `GPU` | Detected | See [Graphics card](#graphics-card) |
| `ADMIN_EMAIL` | `admin@wisp.local` | Database administrator, for `/_/` |
| `ADMIN_PASSWORD` | Generated | Its password |
| `PUBLIC_BASE_URL` | `http://localhost:8080` | The address people type to reach Wisp |

`PORT`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` only exist in the files the installer
writes. In a compose file of your own, use `ports:`, `PB_SUPERUSER_EMAIL` and
`PB_SUPERUSER_PASSWORD`.

## Graphics card

Wisp finds the card by itself when `GPU` is empty. Set it to choose another way:

| `GPU` | For |
|---|---|
| `nvidia` | NVIDIA cards, with the [container toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html) installed on the machine |
| `intel` | Intel graphics |
| `amd` | AMD graphics |
| `dri` | Any other card that appears in `/dev/dri` |
| `none` | No card: the processor does the work |

A running session keeps the setting it started with.

## Accounts

| Variable | Default | What it is |
|---|---|---|
| `ALLOW_REGISTRATION` | `true` | Allow new profiles with a password or OpenID Connect. The first local account can always register. |

When sign-ups are closed, an administrator can create a profile in **Users**
with the person's verified email. If necessary, temporarily turn password
sign-in back on to add a profile. OIDC sign-in does not require the password.

### OpenID Connect

Sign in as a Wisp administrator and open **Administration → Authentication**.
Changes apply without restarting Wisp. Only **Password** is enabled by default.

1. Copy the redirect URI (`https://your-wisp-host/api/oauth2-redirect`) into the
   provider's settings. Register Wisp as a confidential web client with the
   authorization code flow, PKCE (S256) and the `openid`, `email` and `profile`
   scopes.
2. Add a provider. Enter a display name, the HTTPS issuer, client ID and secret.
   Wisp discovers the endpoints automatically. Alternatively, enter the HTTPS
   authorization, token and UserInfo URLs manually. UserInfo must return `sub`,
   `email` and `email_verified: true`. For issuers without UserInfo, Wisp uses
   the signed ID token and the issuer's published keys.
3. Save, then verify the provider with your administrator account. Allow the
   sign-in popup. The verified email must match your Wisp profile.
4. To require OpenID Connect, make sure each user's email is verified at the provider.
   Turn off **Password** within ten minutes of verifying administrator access.
   Turn it back on before changing providers.

You can add up to three providers. Removing one disconnects its accounts, not
their Wisp profiles. Make sure users have another way to sign in first.
Leave the secret blank when editing the same client to keep it. Protect the
PocketBase database and its backups.

**Signing in**

- **Existing local profile:** Select the profile and choose a provider. On first
  sign-in Wisp links the account whose verified email matches the profile.
  Only enable providers you trust to verify addresses, including administrators'.
  If the local email was unverified, Wisp invalidates the old password and
  sessions to protect against accounts created by someone else. To keep your
  password, link the provider from **Profile** while signed in locally instead.
  A second identity at the same provider cannot replace an existing link.
- **No profile yet:** Choose **New profile** and select the provider. Wisp
  creates a player profile without asking for a local password. Administrators
  manage roles in **Users**, not at the provider.
- **Passwords disabled:** The sign-in screen shows providers instead of a list
  of profiles. A first sign-in creates a profile only if sign-ups are open.

## Sessions

| Variable | Default | What it is |
|---|---|---|
| `IDLE_TIMEOUT` | `30m` | How long a session stays up with nobody connected |
| `SPAWN_TIMEOUT` | `30s` | How long an app has to start before Wisp gives up |
| `PULL_TIMEOUT` | `10m` | How long an image download may take |
| `CLEANUP_INTERVAL` | `60s` | How often Wisp looks for sessions to stop |
| `SESSION_RETENTION` | `24h` | How long stopped sessions stay in the history |

Durations are written `90s`, `10m` or `2h`.

## Keyboard

`XKBLAYOUT`, `XKBVARIANT` and `XKBMODEL` set the keyboard layout of the apps, for
example `XKBLAYOUT: fr`.

## Streaming

By default the video goes through Wisp over WebSocket, so there is no port to
open beside Wisp's own.

A [TURN relay](/guide/docker#a-relay-to-play-away-from-home) adds a WebRTC option.
**Automatic** prefers WebSocket when Wisp responds within 15 ms. Otherwise it uses
the server default. Each device can override this in **Display → Connection**.

| Variable | What it is |
|---|---|
| `SELKIES_TURN_HOST`, `SELKIES_TURN_PORT` | Where the relay is |
| `SELKIES_TURN_SHARED_SECRET` | The secret the relay was started with |
| `SELKIES_TURN_PROTOCOL` | `tcp` where UDP is blocked. `udp` by default |
| `SELKIES_TURN_TLS` | `true` if the relay has a certificate |
| `SELKIES_STUN_HOST`, `SELKIES_STUN_PORT` | A server that tells browsers their public address. The relay does it too |
| `SELKIES_MODE` | Set `webrtc` to use WebRTC when **Automatic** doesn't detect a fast route to Wisp. Defaults to `websockets`. |

They apply to the sessions started afterwards.

## Storage and network

The defaults suit the compose file of the installer.

| Variable | Default | What it is |
|---|---|---|
| `PB_DATA_DIR` | `/app/pb_data` | The database, in the container |
| `DATA_ROOT` | `/data` | The files of the apps, in the container |
| `HOST_DATA_ROOT` | Detected | Where `DATA_ROOT` is on the machine. Set it if apps cannot find their files |
| `BROWSE_ROOTS` | Empty | Extra [folders administrators can browse](/guide/apps#where-files-are-kept), separated by `:`. `DATA_ROOT/shared` is always included |
| `DOCKER_NETWORK` | Detected | The Docker network that apps join |
| `PUID`, `PGID` | `1000` | The user and group that own the files |
| `HTTP_ADDR` | `:8080` | Address Wisp listens on, in the container |
