# Apps and Games

With no apps installed, an administrator sees the catalog right away.
After that, open **Add an app** in **Apps** to browse it again.
Search by name or filter by type, then select an app to install it. The catalog
only offers apps you haven’t installed yet. To change an installed app, open
its menu in **Apps** and choose **Configure**.

## The catalog

| App | What it is |
|---|---|
| Azahar | Nintendo 3DS emulator |
| Cemu | Wii U emulator |
| Eden | Nintendo Switch emulator |
| Eden NX2 | Independent Eden fork with experimental Nintendo Switch 2 support |
| Firefox | Web browser |
| Heroic | Epic, GOG and Amazon Games launcher |
| Lutris | Linux game launcher, with Wine |
| PCSX2 | PlayStation 2 emulator |
| RecompLauncher | Native PC versions of console games, rebuilt from your own copies |
| RetroArch | Emulator for many older systems |
| RPCS3 | PlayStation 3 emulator |
| Steam | Steam client. Its first launch downloads several GB |
| Xemu | Original Xbox emulator |

Wisp ships no games, ROMs or console system files. You bring your own.

## Where files are kept

An app uses two kinds of folders, both under `data/` next to your
`docker-compose.yml`:

```
data/
├── users/<user id>/<app>/    # settings and saves, one folder per person
└── shared/                   # files everyone uses
    ├── roms/
    ├── SteamLibrary/
    ├── heroic-games/
    └── lutris-games/
```

When installing an app, click **Change** to browse the server’s shared folders.
Open a folder and click **Choose this folder**, or type a full path. To change it
later, open **Configure**, click **Change** and use the folder button. Per-user
folders take a name instead: Wisp creates them separately for each person.

To browse a NAS folder, mount it at the **same path** inside the Wisp container
and add it to `BROWSE_ROOTS`. For example, add these entries to the existing
`launcher` service in `docker-compose.yml`, then run `docker compose up -d`:

```yaml
environment:
  BROWSE_ROOTS: /mnt/games
volumes:
  - /mnt/games:/mnt/games:ro
```

This gives Wisp read-only access for browsing. The app’s own read-only setting
controls whether the app can write to the folder. You can still type a host
path that Wisp cannot browse.

Steam downloads and prepares its updates in `SteamLibrary/downloading`, next to the
games. Some updates rebuild most of a game, so keep as much free space there as your
largest game takes. Everyone shares this folder: let one person's updates finish before
someone else opens Steam.

## ROMs

All emulators, and RecompLauncher, read the same `roms` folder. They cannot
modify it.

RetroArch needs one subfolder per system, because the same file extension can
belong to several of them:

```
roms/
├── nes/
├── snes/
├── gba/
├── megadrive/
└── psx/
```

::: details All the RetroArch folder names
`arcade`, `atari2600`, `atari7800`, `dos`, `dreamcast`, `gamegear`, `gb`, `gba`,
`gbc`, `gc`, `jaguar`, `lynx`, `mastersystem`, `megadrive`, `msx`, `n64`, `nds`,
`neogeo`, `nes`, `ngp`, `ngpc`, `pcengine`, `ps2`, `psp`, `psx`, `saturn`,
`scummvm`, `sega32x`, `segacd`, `snes`, `virtualboy`, `wii`, `wonderswan`,
`wonderswancolor`
:::

### PlayStation 2

PCSX2 reads the `ps2` subfolder of `roms`, the same as RetroArch. If you install both,
the Library lists these games once for each.

The console BIOS is shared by all profiles. When installing PCSX2 or in **Configure**,
choose the folder that contains your `.bin` file, or upload it to Wisp. Choosing
a folder keeps the BIOS on your NAS. Uploading uses `data/shared/bios/ps2/`
instead and never replaces or removes files on the NAS.

For a game on several discs, add a `.m3u` file that lists them. The Library then shows
the game once, and starts its first disc. To change discs, open the menu of PCSX2 with
`Esc`, or by pressing both sticks of the gamepad.

### Cemu

Starting a Wii U game from the Library opens it in full screen. Opening Cemu
from **Apps** keeps your usual window settings. For mods, choose a Wii U
graphic pack containing `rules.txt`, not a Switch version.

### Eden and Eden NX2

Starting a game from the library opens it in full screen. Opening the emulator
from **Apps** keeps your usual window settings.

An administrator sets `prod.keys` and the optional `title.keys` for all
profiles in **Configure**. Choose the folder on your NAS or upload the files
to Wisp. Both emulators use `data/shared/keys/switch/` for uploads. Only the
two named files are mounted, read-only, not the rest of the folder.

If a shared file is missing, neither emulator falls back to personal copies.
Wisp leaves those copies untouched.

[Eden NX2](https://github.com/eden-nx2/eden-nx2) has separate settings, saves and
personal files. It does not import your Eden profile. If both apps use the same
ROM folder, the Library shows each game once per app.
Eden NX2 also lists `.nup` files and game folders containing `exefs/main`.

Wisp lists a playable Nintendo Switch 2 Edition (`.nup`) separately from the
original Switch game. Standalone patches and DLC are not listed. When Wisp
recognizes several copies of the same edition, it picks the newest labeled
version, preferring a bundle at the same version. It does not install updates
or change the files in your ROM folder.

## The library

**Library** is always in the menu. Wisp opens it by default when you have
visible games. If you have none or hide them all, Wisp opens **Apps** instead.
Click a cover or title to show the game in the banner above the library.
Use **Play** in the banner or in the center of the cover to start the game.

- Open an emulator once to list its games for everyone who shares the ROM
  folder. Open it again after adding or removing games. Only the emulator
  needs access to the ROMs, not the Wisp container.
- Covers and titles are shared. Your hidden games, play history, settings,
  saves and mods stay private. Steam and RecompLauncher list the games
  installed for your profile.
- The game you started last is at the top, ready to continue.
- Games are sorted by name. **View** also sorts them by last launch, picks a
  platform and shows the games you hid.
- Sign in to Steam once before you start one of its games from the library.
- To hide a game, use the **⋮** menu on its cover.
- To keep an app out of the library, open **Configure** and turn off **Show games
  in the Library**.

Heroic, Lutris and Firefox do not add anything to the library.

## Big Picture

Steam, RecompLauncher and Heroic have a full-screen view for a TV or a gamepad. An
administrator can open **Configure** on the app and turn on **Open in Big Picture**. It
applies to everyone, the next time the app starts.

- Games opened from the library still start directly.
- In Heroic, this view is called Console Mode.
- RecompLauncher only opens in it once its first setup is done.

## Mods

Games in Cemu, Eden and Eden NX2, and some in Steam, can have mods. Choose **Mods** in
the banner or the **⋮** menu on its cover. **Browse** finds and installs those of
[GameBanana](https://gamebanana.com), for the games Wisp knows there. For any other,
download the mod yourself and import its archive. The switch next to an installed mod
turns it on or off, from the next time the game starts.

- Mods belong to the person who installs them. Nobody else's game changes, even in a
  shared Steam library: Wisp only adds links there, which lead to each person's own mods.
- You can close the mods window during a download. Wisp keeps downloading and
  shows the game name and progress in a notification. Open **Mods** on that
  same game to manage the installation.
- When an archive holds several variants, Wisp adds them all, turned off. Turn on
  the one you want.
- The standalone edition of *Torna – The Golden Country* has its own mods.
  Import archives made for that edition. A *Xenoblade Chronicles 2* mod that
  requires the Torna DLC is not necessarily compatible.
- **Mods** is missing from a game that the emulator has not identified yet. Open the
  emulator once.
- `.bnp` files are patches for BCML, not mods Wisp can install. Look for a `.zip`,
  `.7z` or `.rar` version.
- Some games also ask you to turn mods on in their own menu, such as Darkest Dungeon
  and Dicey Dungeons.

::: details The Steam games that can have mods
Clair Obscur: Expedition 33, Darkest Dungeon, Dicey Dungeons, Final Fantasy VII Remake
and Rebirth, Kingdom Come: Deliverance I and II, Lethal Company, My Time at Sandrock,
Stellar Blade, Subnautica, Subnautica: Below Zero, and Valheim in its Windows version.

Wisp adds [BepInEx](https://github.com/BepInEx/BepInEx) to those that need it, unless
the game already has it. Start Steam once after updating Wisp, so that it finds where the
games are.
:::

- **Allow mods** is on by default for supported apps. An administrator can turn
  it off during installation or later in **Configure**. Mods already installed
  stay in place.

## Updates

When a new catalog configuration is available, an administrator can select the
up arrow on the app card or use its **⋮** menu to review the versions. Stop the app on
all profiles before confirming. The upgrade keeps your folder choices, custom
settings, saves and play history. You do not need to uninstall the app.

Updating the Docker image is a separate action in the same menu. Sessions
already running keep the old image until they stop.

## An image of your own

**Add an app**, then **Custom image**, installs any container image that serves
its desktop with [Selkies](https://github.com/selkies-project/selkies)
2 on port 3000. The desktop images of
[LinuxServer.io](https://docs.linuxserver.io/images/) do.

## A catalog of your own

To share several apps, put them in a Git repository. An administrator adds its
address under **Add an app**, then **Repositories** in the top right. The
[catalog documentation](https://github.com/KevinBonnoron/wisp/tree/main/apps/server/catalog)
describes the files it needs.
