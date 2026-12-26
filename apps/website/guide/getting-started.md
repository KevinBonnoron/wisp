# Getting Started

Wisp runs desktop apps and games on your server and streams them to a browser.
This page takes you from nothing to a running app.

## What you need

- A Linux machine with [Docker](https://docs.docker.com/engine/install/) and its
  Compose plugin. Most app images are `amd64` only.
- An account that can use Docker: `docker info` should work without `sudo`.
- A graphics card if you want to play. Wisp works without one, but the processor
  then encodes the video.

## Run it

Open a terminal in the folder where Wisp should live, and run:

```bash
curl -fsSL https://kevinbonnoron.github.io/wisp/install.sh | bash
```

The [installer](https://github.com/KevinBonnoron/wisp/blob/main/install.sh)
detects your graphics card and asks a few questions. It then writes
`docker-compose.yml` and `.env`, downloads Wisp and starts it. When it is done,
it prints the address to open.

| It asks for | Default |
|---|---|
| Graphics card | The one it detected |
| Port | `8080` |
| Timezone | The one of the machine |
| Email and password of the database administrator | `admin@wisp.local` and a generated password |
| Public address | `http://localhost:8080` |

The database administrator is not a Wisp account. You only need it to open the
database at `/_/`, for example to reset someone's password.

### Without the installer

Put this in `docker-compose.yml`:

```yaml
name: wisp

services:
  launcher:
    image: ghcr.io/kevinbonnoron/wisp:latest
    environment:
      TZ: Europe/Paris
      # nvidia, intel, amd or dri. Leave empty without a graphics card.
      GPU: ""
      PB_SUPERUSER_EMAIL: admin@wisp.local
      PB_SUPERUSER_PASSWORD: choose-a-password
      PUBLIC_BASE_URL: http://localhost:8080
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - ./pb_data:/app/pb_data
      - ./data:/data
    networks:
      - wisp
    ports:
      - "8080:8080"
    security_opt:
      - seccomp:unconfined
      - apparmor:unconfined
    shm_size: "2gb"
    restart: unless-stopped

networks:
  wisp:
```

Then:

```bash
docker compose up -d
```

### Scripted installs

Give the answers as environment variables and pass `--yes`:

```bash
set -euo pipefail
curl -fsSL https://kevinbonnoron.github.io/wisp/install.sh |
  GPU=intel PORT=8080 PUBLIC_BASE_URL=https://wisp.example.com bash -s -- --yes
```

`bash -s -- --help` lists every variable.

## Create your account

Open <http://localhost:8080> and sign up with an email and a password. The first
account is the administrator. The next ones are players: they use the installed
apps but cannot add any.

::: warning
Until that first account exists, anyone who reaches the server can claim it.
Create yours before you do anything else.
:::

Sign-ups stay open afterwards. To close them, set
[`ALLOW_REGISTRATION`](/guide/configuration#accounts) to `false`. You can still
add people yourself, from **Users**.

## Install an app

1. Pick your first app from the catalog. If you already have apps, open
   **Apps** and click **Add an app**. Try **Firefox**: it needs no graphics card.
2. Click **Install**. The defaults are fine, and you can change them later with
   **Configure**.
3. The app appears in **Apps** and shows the progress of its download.

Apps that read shared files, such as emulators, show the folder they use before
you install them. See [Apps and games](/guide/apps).

## Open it

Click the app. Wisp starts a container for you and shows the app as soon as it
draws something.

The Wisp button at the top of the screen opens the session menu: stop, full
screen, picture quality, sound, controllers and guests. See
[Sessions](/guide/sessions).

## On a phone or a TV

Open the same address in the browser of the device. A gamepad works there
without any setup.

If you serve Wisp over HTTPS, a phone or a computer can also install it from the
browser as an app of its own.
