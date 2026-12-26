<h1 align="center">
  <img src="apps/client/public/wisp.svg" width="112" height="112" alt="">
  <br>
  Wisp
</h1>

<p align="center">
  <strong>Run your apps and games on your Linux server. Play in any browser.</strong><br>
  <a href="#install">Install</a> ·
  <a href="https://kevinbonnoron.github.io/wisp/guide/apps">App catalog</a> ·
  <a href="https://kevinbonnoron.github.io/wisp/">Documentation</a>
</p>

![Wisp Library with Battle for Wesnoth selected, six game covers and a running Firefox session](apps/website/public/screenshots/library.jpg)

Wisp streams Steam, emulators and desktop apps to your computer, phone or TV.
Each person gets a separate container for each app, with their own settings and
saves. You can share the game files without sharing a profile.

## Install

You need a Linux machine with Docker and its Compose plugin. In the folder where
Wisp should live, run the [installer](install.sh):

```bash
curl -fsSL https://kevinbonnoron.github.io/wisp/install.sh | bash
```

It detects your graphics card, asks a few questions, writes `docker-compose.yml`
and `.env`, then starts Wisp on <http://localhost:8080>. To write the compose file
yourself, see
[Getting started](https://kevinbonnoron.github.io/wisp/guide/getting-started#without-the-installer).

## From the catalog to your first session

1. **Create your account.** The first account becomes the administrator. Set it
   up before anyone else can reach the server.
2. **Pick Firefox in the catalog.** Wisp opens the catalog automatically on a
   fresh install. Later, use **Apps → Add an app** to see what’s still available.
3. **Open Firefox from Apps.** It runs on the server, with picture and sound
   streamed to your browser. There’s nothing to install on the device you’re using.

| Browse the catalog | Launch an installed app |
|---|---|
| ![Add an app with category filters, search and repository controls](apps/website/public/screenshots/catalog.jpg) | ![Installed apps with Firefox running in the sidebar](apps/website/public/screenshots/apps.jpg) |

### Play from your library

Wisp finds games in Steam, RecompLauncher and supported emulators. Select a
cover to preview the game in the banner, then press **Play** to launch it.
You can browse with a gamepad, a touchscreen or a mouse.

Wisp looks up Nintendo titles using [GameTDB](https://www.gametdb.com/),
[Nintendo](https://www.nintendo.com/en-gb/), [WiiUBrew](https://wiiubrew.org/wiki/Title_database)
and [NSWDB](https://nswdb.com/). It keeps the catalogs locally and refreshes
them weekly. If ScreenScraper has no matching cover, Wisp tries GameTDB for
Wii U and Switch, or Nintendo for Switch 2. Games still launch offline.

[Set up your games](https://kevinbonnoron.github.io/wisp/guide/apps) with files
on the server or a mounted NAS. Wisp doesn’t include games, ROMs or console
system files.

### Invite someone to play

Open the Wisp button at the top of a session and choose **Guests**. Send an
invite link so a friend can watch without an account. Give them a gamepad slot
when they’re ready to join in. Your keyboard, mouse and files stay private.

| Firefox streamed to a browser | One player and one viewer |
|---|---|
| ![Firefox displaying the Wikipedia article on will-o’-the-wisps](apps/website/public/screenshots/session.jpg) | ![Guests panel with gamepad controls and live stream statistics](apps/website/public/screenshots/guests.jpg) |

<details>
<summary>Screenshot credits</summary>

The demo library uses Steam artwork for
[The Battle for Wesnoth](https://store.steampowered.com/app/599390/),
[Endless Sky](https://store.steampowered.com/app/404410/),
[Mindustry](https://store.steampowered.com/app/1127400/),
[OpenTTD](https://store.steampowered.com/app/1536610/),
[SuperTux](https://store.steampowered.com/app/1572920/) and
[Teeworlds](https://store.steampowered.com/app/380840/).
The Firefox session shows [Will-o’-the-wisp](https://en.wikipedia.org/wiki/Will-o%27-the-wisp)
by Wikipedia contributors ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).

</details>

## Documentation

- [Sessions and gamepads](https://kevinbonnoron.github.io/wisp/guide/sessions)
- [Configuration](https://kevinbonnoron.github.io/wisp/guide/configuration) and [Docker deployment](https://kevinbonnoron.github.io/wisp/guide/docker)
- [Troubleshooting](https://kevinbonnoron.github.io/wisp/guide/troubleshooting) and [HTTP API](https://kevinbonnoron.github.io/wisp/guide/api)

## Desktop client

`task desktop:run` builds a native window for a Wisp server, for Linux, Windows
and macOS. It asks for the address once and remembers it.

## Development

The repository ships a Nix dev shell with everything it needs. With
[direnv](https://direnv.net), `direnv allow` loads it; otherwise `nix develop`.

```bash
task install
task dev
```

That runs the Go server on port 8080, restarted on every change, and the client
on <http://localhost:5173>, which is the one to open. `task --list` has the rest:
`build`, `lint`, `type-check`, `test`, `docs:dev`.

| Folder | What is in it |
|---|---|
| `apps/server` | Go server: API, [PocketBase](https://pocketbase.io), session containers and their proxy |
| `apps/server/catalog` | The [app catalog](apps/server/catalog/README.md) and the images it builds |
| `apps/client` | [React](https://react.dev) client, and the menu shown inside sessions |
| `apps/desktop` | Desktop client, with [Wails](https://v3.wails.io) |
| `apps/website` | The documentation |
| `docker` | The Wisp image |

The streaming itself is done by
[Selkies](https://github.com/selkies-project/selkies), inside each container.

When a migration in `apps/server/migrations` changes a collection, update
`apps/client/src/lib/types.ts` to match: those types are written by hand.

## License

MIT. See [LICENSE](LICENSE).
