package steam

// A second Steam started while the image's own one boots takes its place, and Steam ignores links
// until the account is signed in, which it marks by logging ExecCommandLine.
const openLinkScript = `
log="$HOME/.local/share/Steam/logs/console_log.txt"
commands() { cat "$log" 2>/dev/null | grep -c ExecCommandLine; }
if ! pgrep -x steamwebhelper >/dev/null; then
  before=$(commands)
  tries=0
  until [ -e "$XDG_RUNTIME_DIR/selkies-autostart.lock" ] || [ $tries -ge 30 ]; do
    sleep 1
    tries=$((tries + 1))
  done
  sleep 1
  shown=0
  while pgrep -x 'steam|wrapped-steam' >/dev/null && [ "$(commands)" = "$before" ] && [ $shown -lt 120 ]; do
    sleep 1
    if pgrep -x steamwebhelper >/dev/null; then shown=$((shown + 1)); fi
  done
fi
if pgrep -x steam >/dev/null; then exec steam "$1"; fi
exec wrapped-steam "$1"
`

// HotLaunchCommand asks the container's Steam to start a game.
func (p *Provider) HotLaunchCommand(params map[string]string) []string {
	appID := params["STEAM_APPID"]
	if appID == "" {
		return nil
	}

	return openLink("steam://rungameid/" + appID)
}

// BigPictureCommand asks the container's Steam to open Big Picture.
func BigPictureCommand() []string {
	return openLink("steam://open/bigpicture")
}

func openLink(link string) []string {
	return []string{"/command/with-contenv", "sh", "-c", openLinkScript, "wisp-steam-link", link}
}
