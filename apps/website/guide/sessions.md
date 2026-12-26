# Sessions

A session is an app running for you on the server. Your settings and saves are
kept when it stops.

## The session menu

Click the Wisp button at the top of the screen, or press `Win`+`Alt`+`O`
(`Cmd`+`Option`+`O` on a Mac).

| Tab | What you find there |
|---|---|
| General | Clipboard, keyboard layout, keeping the session alive |
| Display | Connection, picture quality, frame rate, resolution |
| Audio | Sound, output device, microphone |
| Pads | Controllers and their layout |
| Files | Send files to the session and get them back |
| Guests | Invite people and choose who plays |

The same menu shows the frame rate, the latency and the load of the server. To keep
them in the corner of the picture while you play, turn on **On-screen statistics** in
**Display**.

### When the picture stutters

After a few seconds of stutter, Wisp says whether the connection, your device or the
server is behind it, and offers one lighter setting. Choose **Ignore** to stop the
suggestions until you reopen the session.

The new setting is saved to your profile. You can change it back in **Display**.

### Playing away from home

With a [relay](/guide/docker#a-relay-to-play-away-from-home), **Display → Connection**
shows the current transport and lets you choose:

- **Automatic** (default): when you open or resume a session, Wisp checks how quickly
  the server responds. If it responds within 15 ms, the picture goes through Wisp.
  Otherwise, or if the check fails, the server's default applies.
- **Via Wisp**: use WebSocket over the same route as the website, without TURN.
- **WebRTC**: allow a TURN relay when a direct connection isn't available.

Changing the setting reloads the stream, not the app. **Automatic** never switches
during play. If you previously chose **At home** or **Away**, select **Automatic**
to let Wisp choose again.

Each device keeps its own choice. A session has one connection at a time: resuming it
on another device moves everyone in it, guests included, to that device's choice.

### Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Win`+`Alt`+`O` | Open or close the menu |
| `Win`+`Alt`+`W` | Free the mouse |
| `Win`+`Alt`+`F` | Full screen |
| `Win`+`Alt`+`H` | Back to Wisp, the session keeps running |
| `Win`+`Alt`+`Q` | Stop the session |

## The mouse in games

When a game hides its cursor, to let you look around, a click captures the mouse
as on a computer. The Wisp button hides meanwhile. You get your cursor back when
the game shows its own again, for example in its menus, or by pressing
`Win`+`Alt`+`W` or `Esc`.

## Guests

Open **Guests** and send the invite link. Whoever opens it joins without an
account.

- A guest starts as a viewer. Click the controller icon to let them play.
- A player only controls a gamepad. Guests never get your mouse, your keyboard
  or your files.
- The bin icon removes a guest at once.
- **Regenerate link** makes the previous link useless.

The guest's browser must be able to reach your server. Away from home, that
means a [public address](/guide/docker#behind-a-reverse-proxy) or a VPN.

## Gamepads

Plug the gamepad into the device you are using, then press one of its buttons:
browsers only reveal it after that. It works in the app and in Wisp itself.

| In Wisp | Button |
|---|---|
| Confirm, go back | As on the console: A and B, or ✕ and ○ |
| Options | Y, or △ |
| Change section | L2 and R2 |
| Change filter | L1 and R1 |

Wisp recognises Nintendo, Xbox and PlayStation layouts. If confirm and back are
swapped, choose the layout in **Pads**.

## When a session stops

A session stops when you ask for it, or after 30 minutes without anyone
connected. Turn on **Keep session alive** in the menu to leave it running, or
change the delay with [`IDLE_TIMEOUT`](/guide/configuration#sessions).

Closing the tab does not stop it. You find it again under **Running now**, and
can resume it from another device.
