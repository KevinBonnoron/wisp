# Troubleshooting

Start with the logs, which name most problems:

```bash
docker compose logs -f launcher
```

## Installation

### Cannot reach the Docker daemon

Docker is not running, or your account may not use it:

```bash
sudo systemctl start docker
sudo usermod -aG docker "$USER"
newgrp docker
docker info
```

### The NVIDIA card is not used

The driver alone is not enough. Install the
[container toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html),
then:

```bash
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

Then restart Wisp: `docker compose restart`. If `.env` sets `GPU`, make it
`GPU=nvidia` and run `docker compose up -d` instead.

### Wisp does not start

- **The port is taken**: change `PORT` in `.env`.
- **The Docker socket is elsewhere**, as with rootless Docker: change its path in
  `docker-compose.yml`.

### "Can't reach the server"

Wisp opens from the browser's cache, but the server does not answer. It keeps
trying, and comes back on its own once the server does. If it does not, choose
**Reopen Wisp** to see what the browser says:

- **A security warning**: the browser does not trust the certificate. With
  Caddy's `tls internal`, see
  [Behind a reverse proxy](./docker.md#behind-a-reverse-proxy).
- **A sign-in page**: the session of the proxy in front of Wisp has expired.
- **No connection**: Wisp is stopped, or the device is on another network.

## Signing in

### Cannot sign in with OpenID Connect

Allow popups and check that the callback registered with the provider matches
the URL in **Administration → Authentication**. The browser and Wisp must both
trust the provider's HTTPS certificate. Check that the provider supplies a
verified email at UserInfo or, if that endpoint is absent, in the signed ID token.
For a first sign-in, the verified email must match the selected profile.
After that, use the same account at that provider, not a different one with the
same email address.

If the provider is unavailable and password sign-in is disabled, sign into
`/_/` with the PocketBase superuser, open the `users` collection options and
enable password authentication. Sign in with an existing local administrator,
then review **Administration → Authentication**. This does not reset local
passwords.

### Someone forgot their password

An administrator can open **Users**, choose that person and set a new password.
If you are the only administrator, set it in the `users` collection of the
database, at `/_/`, with the database administrator.

### The database administrator is lost

```bash
docker compose exec launcher /usr/local/bin/wisp superuser upsert you@example.com 'a-new-password'
```

## Sessions

### An app does not start

An app that takes longer than 30 seconds is stopped. If yours is only slow, raise
`SPAWN_TIMEOUT`, for example to `90s`. Otherwise, read its own logs while it
starts:

```bash
docker ps --filter label=launcher.session
docker logs -f <container>
```

### The picture is slow or blurry

1. Look at the figures in the session menu. A processor close to 100% usually
   means the graphics card is not used: check [`GPU`](/guide/configuration#graphics-card).
2. On Wi-Fi, choose a lighter **Picture quality** in **Display**.
3. Open Wisp over HTTPS. Without it, browsers do not decode the video with the
   graphics card.

### A video format is greyed out

The browser cannot play it. Firefox, and browsers built on it such as Zen, can
play H.265 but leave it off: open `about:config`, set
`dom.media.webcodecs.h265.enabled` to `true`, then reload the session.

### The session menu is incomplete

The app runs an old image. Choose **Update** in its **⋮** menu. If its image was
changed by hand, open **Configure** and click **Restore the catalog settings**
first.

### The mouse is stuck in the app

Press `Win`+`Alt`+`W` or `Esc`.

### The gamepad is not detected

Press one of its buttons with the Wisp tab in front. Outside `localhost`, some
browsers only allow gamepads over HTTPS.

## Library

### Games are missing

- Check that **Show games in the Library** is on in **Configure**. Start the
  emulator to refresh the list for everyone sharing the [ROM folder](/guide/apps#roms).
  Wisp does not scan the folder itself.
- RetroArch needs [one folder per system](/guide/apps#roms), and PCSX2 reads
  `roms/ps2`.
- Check the folder in **Configure**. It is a path on the machine that runs Wisp,
  not on yours.

## The disk is full

Images of apps you no longer use can go:

```bash
docker image prune -a
```

This also removes the images of installed apps that are not running. Wisp
downloads them again when needed.

What people keep in their apps is in `data/users`.

## Still stuck?

[Open an issue](https://github.com/KevinBonnoron/wisp/issues) with the end of the
logs and what you were doing.
