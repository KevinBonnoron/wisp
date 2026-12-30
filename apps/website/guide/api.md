# API Reference

Everything is served on Wisp's port. This page is for people who script Wisp or
work on it.

## Authentication

Accounts live in [PocketBase](https://pocketbase.io/docs/), which is part of
Wisp. In local or hybrid mode, sign in with a password to get a token:

```bash
curl -X POST http://localhost:8080/api/collections/users/auth-with-password \
  -H 'Content-Type: application/json' \
  -d '{"identity":"you@example.com","password":"your-password"}'
```

Send it as `Authorization: <token>` with the other requests.

`GET /api/registration-status` returns `passwordEnabled`, `canRegister` and
`providers` (name and display name). Sign in through PocketBase's `users`
collection with the chosen provider and `/api/oauth2-redirect` as callback.
Pass `createData: { profileId }` for a selected profile or
`createData: { register: true }` to create one. The first sign-in links an
existing profile by verified email. The selected ID must match that profile.

Administrators can read [authentication settings](./configuration#openid-connect)
with `GET /api/admin/authentication`. Use `PUT` on that route to set
`passwordEnabled`. Use `PUT` or `DELETE` on `/api/admin/authentication/{name}`
to save or remove a provider (`oidc`, `oidc2` or `oidc3`). The response never
includes client secrets.

## Sessions

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/sessions` | Start an app. Body: `{ "appId" }` or `{ "shortcutId" }` |
| `GET` | `/api/sessions/active` | Your running sessions |
| `POST` | `/api/sessions/:id/open` | Set the cookie that opens `/s/:id/` in this browser |
| `POST` | `/api/sessions/:id/stop` | Stop it and remove its container |
| `GET` | `/api/sessions/:id/progress` | Progress of the start, as server-sent events |
| `GET` | `/api/sessions/:id/logs` | Logs of the container, as server-sent events |

A session goes from `starting` to `ready`, then `stopped`, or `failed` when it
could not start.

`/s/:id/` forwards HTTP and WebSocket traffic to the app. It only accepts the
owner, who has the cookie set by `open`, and the guests of the session.

## Guests

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/sessions/:id/invite` | The invite token and its path |
| `POST` | `/api/sessions/:id/invite/rotate` | Replace the token |
| `GET` | `/api/sessions/:id/participants` | The guests of the session |
| `DELETE` | `/api/sessions/:id/participants/:participantId` | Remove one |
| `GET` | `/api/invites/:token` | What an invite leads to. No account needed |
| `POST` | `/api/participants/claim` | Join. Body: `{ "inviteToken", "displayName" }`. No account needed |
| `POST` | `/api/participants/leave` | Leave the session |

## Apps

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/catalog` | The apps of every enabled catalog |
| `GET` | `/api/catalog/sources` | The catalogs and their state |
| `POST` | `/api/apps/:id/update` | Download the image again. Administrators only |
| `GET` | `/api/apps/:id/progress` | Progress of the download, as server-sent events |
| `GET` | `/api/registry/search`, `/api/registry/tags` | Image suggestions for the custom image form |

## Mods

`:id` is a game of yours, from `app_shortcuts`.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/mods/shortcuts` | The ids of your games that can have mods |
| `GET` | `/api/shortcuts/:id/mods` | The mods installed, and the installs in progress |
| `POST` | `/api/shortcuts/:id/mods` | Install one in the background. Body: `{ "modId", "fileId" }` |
| `POST` | `/api/shortcuts/:id/mods/import` | Install the archive sent as the body. Its file name goes in `?name=` |
| `PATCH` | `/api/shortcuts/:id/mods/:mod` | Turn it on or off. Body: `{ "enabled" }` |
| `DELETE` | `/api/shortcuts/:id/mods/:mod` | Remove it |
| `GET` | `/api/shortcuts/:id/mod-search` | Search with `?q=` and `?page=`. The most liked without `q` |
| `GET` | `/api/shortcuts/:id/mod-search/:modId/files` | The files of a mod that Wisp can install |

## Administration

For administrators only.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/admin/sessions` | The sessions of everyone |
| `POST` | `/api/admin/sessions/:id/stop` | Stop one |
| `DELETE` | `/api/admin/sessions/:id` | Delete its record |
| `GET` | `/api/admin/storage` | Where app files are kept and which folders administrators can browse |
| `GET` | `/api/admin/storage/folders` | List immediate subfolders at `?path=` under a browse root. Returns the nearest existing parent if the folder is missing |

## Records

Users, installed apps, games, sessions and catalog sources are PocketBase
collections: `users`, `apps`, `app_shortcuts`, `sessions`, `catalog_sources`. Read
and watch them with the
[PocketBase API](https://pocketbase.io/docs/api-records/). Its dashboard is at
`/_/`.

`GET /api/health` answers `200` when Wisp is up.
