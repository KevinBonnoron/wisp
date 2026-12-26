package mods

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/sessions"
)

const linkTimeout = 20 * time.Second

// link is a symlink of a game's folder to a player's own files. Everybody shares the
// folder of the game, but the target is a path of the container: it leads each player to
// their files, and nowhere for those who have no mods.
type link struct {
	path   string
	target string
	// optional links give way to what the game's folder already has.
	optional bool
}

// linkScript puts the links of games in place. It runs in the container, which sees the
// folders of the games when Wisp may not. Its arguments are the folder that links lead
// to, the folder of the games, then for each game "game <folder>", "link <path> <target>"
// or "maybe <path> <target>", and "prune <folder>" to drop the links left out.
const linkScript = `
store=$1
common=$2
shift 2
status=0
while [ $# -gt 0 ]; do
  op=$1
  p=$2
  shift 2
  case $op in
    game)
      wanted='|'
      cd "$common" || exit 1
      cd "./$p" 2>/dev/null && skip= || skip=1
      ;;
    link|maybe)
      target=$1
      shift
      [ -z "$skip" ] || continue
      # Below a link are the files of the player, not those of the game.
      case $p in */*) [ -L "${p%%/*}" ] && continue ;; esac
      wanted="$wanted$p|"
      if [ -L "$p" ]; then
        current=$(readlink "$p")
        [ "$current" = "$target" ] && continue
        case $current in "$store"/*) rm -f "$p" ;; esac
      fi
      if [ -L "$p" ] || [ -e "$p" ]; then
        [ $op = maybe ] && continue
        echo "$PWD/$p is already there" >&2
        status=1
        continue
      fi
      mkdir -p "$(dirname "$p")" && ln -s "$target" "$p" || status=1
      ;;
    prune)
      [ -z "$skip" ] || continue
      case $p in */*) [ -L "${p%%/*}" ] && continue ;; esac
      for l in "$p"/*; do
        [ -L "$l" ] || continue
        case $(readlink "$l") in "$store"/*) ;; *) continue ;; esac
        case $wanted in *"|${l#./}|"*) ;; *) rm -f "$l" ;; esac
      done
      ;;
  esac
done
exit $status
`

// steamLinks is what linking the mods of a Steam game takes.
type steamLinks struct {
	app        *core.Record
	feature    feature
	installDir string
	game       steamGame
}

// storePath is where the container sees the mods of all of a player's games.
func (f feature) storePath() string {
	return path.Clean(strings.ReplaceAll(f.TargetPath, "${appId}", ""))
}

// relink updates the links of a game in the player's running container. Without one, the
// links are made when it starts.
func (m *Manager) relink(user *core.Record, g game) error {
	if g.steam == nil {
		return nil
	}

	args, err := m.linkArgs(g)
	if err != nil {
		return err
	}

	return m.runLinks(user, g.steam.app, g.steam.feature, args)
}

// LinkSession puts the links of all of a player's games in place. It is called when the
// container is up, before a game starts in it.
func (m *Manager) LinkSession(app, user *core.Record) {
	f, err := m.feature(app)
	if err != nil || f.Layout != steamLayout {
		return
	}

	shortcuts, err := m.pb.FindAllRecords("app_shortcuts", dbx.HashExp{"user": user.Id, "app": app.Id})
	if err != nil {
		m.logger.Warn("mods not linked", "app", app.GetString("slug"), "err", err)
		return
	}

	var args []string
	for _, shortcut := range shortcuts {
		g, err := m.steamGame(f, app, user, shortcut)
		if err != nil {
			continue
		}

		gameArgs, err := m.linkArgs(g)
		if err != nil {
			m.logger.Warn("mods not linked", "game", g.titleID, "err", err)
			continue
		}
		args = append(args, gameArgs...)
	}
	if len(args) == 0 {
		return
	}

	if err := m.runLinks(user, app, f, args); err != nil {
		m.logger.Warn("mods not linked", "app", app.GetString("slug"), "err", err)
	}
}

func (m *Manager) runLinks(user, app *core.Record, f feature, args []string) error {
	ctx, cancel := context.WithTimeout(context.Background(), linkTimeout)
	defer cancel()
	cmd := append([]string{"sh", "-c", linkScript, "wisp-link-mods", f.storePath(), f.LinkPath}, args...)
	err := m.sessions.Exec(ctx, user, app, cmd)
	if errors.Is(err, sessions.ErrNotRunning) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("link mods: %w", err)
	}

	return nil
}

func (m *Manager) linkArgs(g game) ([]string, error) {
	mods, err := m.enabledByAnyone(g)
	if err != nil {
		return nil, err
	}

	args := []string{"game", g.steam.installDir}
	links, folders := g.steam.game.links(path.Join(g.steam.feature.storePath(), g.titleID), mods)
	for _, l := range links {
		op := "link"
		if l.optional {
			op = "maybe"
		}
		args = append(args, op, l.path, l.target)
	}
	for _, folder := range folders {
		args = append(args, "prune", folder)
	}

	return args, nil
}

// enabledByAnyone lists the mod folders that at least one player has turned on for a game.
func (m *Manager) enabledByAnyone(g game) ([]string, error) {
	shortcuts, err := m.pb.FindAllRecords("app_shortcuts", dbx.HashExp{"app": g.steam.app.Id, "externalId": g.titleID})
	if err != nil {
		return nil, err
	}

	var folders []string
	for _, shortcut := range shortcuts {
		player, err := m.pb.FindRecordById("users", shortcut.GetString("user"))
		if err != nil {
			return nil, err
		}

		other, err := m.steamGame(g.steam.feature, g.steam.app, player, shortcut)
		if err != nil {
			continue
		}

		s, err := other.open()
		if err != nil {
			continue
		}
		mods, err := s.list()
		s.root.Close()
		if err != nil {
			return nil, err
		}

		for _, mod := range mods {
			if mod.Enabled && !slices.Contains(folders, mod.ID) {
				folders = append(folders, mod.ID)
			}
		}
	}

	return folders, nil
}

// links lists what a game's folder needs for these mods, and the folders where links that
// are not listed have to go.
func (g steamGame) links(store string, mods []string) (links []link, folders []string) {
	switch {
	case g.bepInEx:
		folders = []string{".", bepInExPlugins}
		if len(mods) > 0 {
			links = []link{
				{path: "BepInEx", target: path.Join(store, "BepInEx"), optional: true},
				{path: bepInExEntry, target: path.Join(store, bepInExEntry), optional: true},
				{path: "doorstop_config.ini", target: path.Join(store, "doorstop_config.ini"), optional: true},
				// For a game that already has its own BepInEx.
				{path: path.Join(bepInExPlugins, "wisp"), target: path.Join(store, bepInExPlugins)},
			}
		}
	case g.deep:
		folders = []string{g.subdir}
		if len(mods) > 0 {
			links = []link{{path: path.Join(g.subdir, "wisp"), target: path.Join(store, g.subdir)}}
		}
	default:
		folders = []string{g.subdir}
		for _, mod := range mods {
			links = append(links, link{path: path.Join(g.subdir, mod), target: path.Join(store, g.subdir, mod)})
		}
	}

	return links, folders
}

func installDir(shortcut *core.Record) string {
	var metadata struct {
		InstallDir string `json:"installDir"`
	}
	if json.Unmarshal([]byte(shortcut.GetString("metadata")), &metadata) != nil {
		return ""
	}

	return metadata.InstallDir
}
