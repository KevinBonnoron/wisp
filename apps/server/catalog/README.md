# App catalog

The official wisp catalog. Its manifests, icons and translations are embedded in the server binary; the images it builds are published by [`catalog-images.yml`](../../../.github/workflows/catalog-images.yml).

```
manifest.json          # catalog metadata + app list
manifest.schema.json   # JSON Schema of manifest.json
app.schema.json        # JSON Schema of app.json
<slug>/
  app.json             # app manifest
  icon.svg
  i18n/<locale>.json   # translated strings
  Dockerfile           # only when we build our own image
  root/                # files overlaid onto the image
shared/                # scripts used by several images
```

## Adding an app

1. Create a folder such as [firefox/](firefox/) with an `app.json` and an `icon.svg` (white on transparent, square). The folder name is the app's stable slug. To use a different icon, set `icon` to its path relative to `app.json`.
2. Reference an upstream image, or add a `Dockerfile` based on linuxserver.io's [`baseimage-selkies`](https://github.com/linuxserver/docker-baseimage-selkies). Its build context is this directory.
3. Add descriptions and volume labels under `i18n/`, and list the folder in `manifest.json`.
4. Run `task test` to check the catalog.

A minimal `app.json` with a profile folder looks like this:

```json
{
  "$schema": "../app.schema.json",
  "schemaVersion": 1,
  "version": "0.0.1",
  "name": "Firefox",
  "category": "browser",
  "container": { "image": "lscr.io/linuxserver/firefox:latest" },
  "volumes": {
    "profile": { "scope": "perUser", "containerPath": "/config" }
  }
}
```

`name` is the literal display name in every language. The optional `category` is
any slug matching `^[a-z0-9][a-z0-9-]{0,31}$`. Set `container.env` to a map of
strings for any environment variables the image needs.

Bump `version` on every change. Wisp keeps the installed manifest until an
administrator approves a newer version. Keep volume IDs and scopes stable so
existing folder choices carry over. A new Docker image with the same tag is a
separate update.

## Volumes

Key `volumes` by ID in display order. Volume and file IDs match
`^[a-z0-9][a-z0-9-]*$`. Always set `scope` and an absolute `containerPath`.

| Scope | Base directory under `DATA_ROOT` | `hostPath` | Default `mode` |
| --- | --- | --- | --- |
| `perUser` | `users/<id>/` | Defaults to the app slug for at most one volume per app | `rw` |
| `shared` | `shared/` | Required, e.g. `roms` or `bios/ps2` | `ro` |

Use a relative `hostPath`, never an absolute host directory. Use clean paths:
no empty segments, `.`, `..`, backslashes, colons or NULs. Set `mode` to `ro`
(read-only) or `rw` (read-write) to override a default.

To mount only selected subfolders, supply a non-empty `mounts` array as in
[Steam](steam/app.json). Each entry needs a single folder `name`, appended to
both paths, and an explicit `mode`. Grouped volumes cannot set their own `mode`
or declare `files`.

## Setup files

On a simple volume, key `files` by stable IDs unique across the app. Each entry
needs a relative `path` with an extension and a `maxBytes` limit from 1 byte to
16 MiB (16777216 bytes). `required` defaults to `false` and affects only the
setup display, not whether the app can start. See [PCSX2](pcsx2/app.json).

A `perUser` file uses its exact name and belongs to the current profile.
A `shared` file is managed by administrators. They can choose a folder containing a
file with the matching extension or upload one to the default shared folder.
Wisp never writes uploads into a custom shared folder.

To share specific files inside a profile folder, set `singleFile: true` on each
file in a dedicated read-only shared volume nested inside a `perUser` mount, as
in [Eden](eden/app.json). Wisp mounts only the named files, not their folder.
The folder must be visible to Wisp under `DATA_ROOT/shared` or `BROWSE_ROOTS`.
A missing shared file does not expose a personal copy at that path.

## Features

- `shortcuts`: set `provider` to `library-file` for apps that generate a shortcut list. Its `containerPath` defaults to `/config/.local/share/wisp/library.json`. Other providers require an explicit absolute `containerPath`.
- `bigPicture`: omit if unsupported. Set `enabled` to the initial setting; `false` still lets an administrator enable it. The `steam` provider requests the running client's TV mode. Without a provider, the image handles `WISP_BIG_PICTURE=1`.
- `mods`: specify the source, layout and target inside a per-user volume. See [Cemu](cemu/app.json), [Eden](eden/app.json) and [Steam](steam/app.json) for the different layouts.

## Translations

Each app can supply `i18n/<locale>.json` files like this one for Firefox:

```json
{
  "description": "Web browser, sandboxed per user.",
  "volumes": { "profile": "Profile" }
}
```

Use each volume's exact ID as the key, including hyphens. Wisp loads `en`,
`fr` and the catalog's `defaultLocale`. Files and individual strings are optional.
For each string Wisp tries the selected locale, then the catalog default, then
English. If none is available, the description stays empty and the volume's
path serves as its label.

## Running your own catalog

Admins can register other catalogs by repository URL. Such a repository follows
the same layout, with `manifest.json` at its root:

```json
{
  "$schema": "https://raw.githubusercontent.com/KevinBonnoron/wisp/main/apps/server/catalog/manifest.schema.json",
  "schemaVersion": 1,
  "name": "Indie Apps",
  "defaultLocale": "fr",
  "apps": ["my-app", "browsers/firefox"]
}
```

`apps` lists folders relative to the manifest. Each segment starts with a
lowercase letter or digit and contains only lowercase letters, digits and
hyphens. The final segment is the slug (2–63 characters) and must be unique
across the catalog. `defaultLocale` defaults to `en` and accepts two lowercase
language letters, optionally followed by a hyphen and two uppercase region
letters (e.g. `pt-BR`).
