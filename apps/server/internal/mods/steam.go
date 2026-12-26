package mods

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path"
	"strings"
)

// steamLayout is the layout of an app whose games each expect mods their own way.
const steamLayout = "steam"

type steamGame struct {
	gameBananaID int
	// subdir is where mods go, one folder each, from the folder of the game.
	subdir string
	layout layout
	// deep is for games that also read the folders below subdir.
	deep    bool
	bepInEx bool
	// onLinux is for games that also come in a Linux version, whose mods load differently.
	onLinux bool
}

var (
	// Unreal reads the paks of any folder under ~mods. LogicMods and ue4ss need a loader.
	unrealPaks = layout{isMod: hasFile(".pak"), skip: []string{"LogicMods", "ue4ss"}}
	// BepInEx reads the plugins of any folder under plugins. Those with a mod.json are for
	// QModManager, which it replaced: it would ignore them without a word.
	bepInExPlugin = layout{isMod: func(entries []fs.DirEntry) bool {
		return hasFile(".dll")(entries) && !hasFile("mod.json")(entries)
	}}
	warhorseMod = layout{isMod: hasFile("mod.manifest"), keepName: true, plainName: true}
	polymod     = layout{isMod: hasFile("_polymod_meta.json"), keepName: true, plainName: true}
	darkestMod  = layout{isMod: hasFile("project.xml"), keepName: true}
)

const bepInExPlugins = "BepInEx/plugins"

var steamGames = map[string]steamGame{
	"262060":  {gameBananaID: 20599, subdir: "mods", layout: darkestMod},                                         // Darkest Dungeon
	"379430":  {gameBananaID: 18603, subdir: "Mods", layout: warhorseMod},                                        // Kingdom Come: Deliverance
	"1771300": {subdir: "Mods", layout: warhorseMod},                                                             // Kingdom Come: Deliverance II
	"861540":  {subdir: "mods", layout: polymod},                                                                 // Dicey Dungeons
	"1462040": {gameBananaID: 15536, subdir: "End/Content/Paks/~mods", layout: unrealPaks, deep: true},           // Final Fantasy VII Remake
	"2909400": {subdir: "End/Content/Paks/~mods", layout: unrealPaks, deep: true},                                // Final Fantasy VII Rebirth
	"1903340": {gameBananaID: 22597, subdir: "Sandfall/Content/Paks/~mods", layout: unrealPaks, deep: true},      // Clair Obscur: Expedition 33
	"3489700": {gameBananaID: 22632, subdir: "SB/Content/Paks/~mods", layout: unrealPaks, deep: true},            // Stellar Blade
	"264710":  {gameBananaID: 6295, subdir: bepInExPlugins, layout: bepInExPlugin, bepInEx: true},                // Subnautica
	"848450":  {gameBananaID: 12662, subdir: bepInExPlugins, layout: bepInExPlugin, bepInEx: true},               // Subnautica: Below Zero
	"892970":  {gameBananaID: 6506, subdir: bepInExPlugins, layout: bepInExPlugin, bepInEx: true, onLinux: true}, // Valheim
	"1966720": {gameBananaID: 19344, subdir: bepInExPlugins, layout: bepInExPlugin, bepInEx: true},               // Lethal Company
	"1084600": {subdir: bepInExPlugins, layout: bepInExPlugin, bepInEx: true},                                    // My Time at Sandrock
}

// hasFile matches a folder that directly holds a file with this name, or with this
// extension when it starts with a dot.
func hasFile(name string) func([]fs.DirEntry) bool {
	return func(entries []fs.DirEntry) bool {
		for _, e := range entries {
			found := e.Name()
			if strings.HasPrefix(name, ".") {
				found = path.Ext(found)
			}
			if !e.IsDir() && strings.EqualFold(found, name) {
				return true
			}
		}

		return false
	}
}

const (
	bepInExRelease = "https://api.github.com/repos/BepInEx/BepInEx/releases/latest"
	bepInExAsset   = "BepInEx_win_x64_"
	// The library through which the game loads BepInEx.
	bepInExEntry = "winhttp.dll"
)

// installBepInEx adds the loader to a player's mods for a game, once.
func (m *Manager) installBepInEx(ctx context.Context, s *store, work, dir string) error {
	if _, err := s.root.Stat(path.Join(dir, bepInExEntry)); !errors.Is(err, fs.ErrNotExist) {
		return err
	}

	resp, err := m.source.open(ctx, m.bepInExRelease)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	var release struct {
		Assets []struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
			Size int64  `json:"size"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&release); err != nil {
		return err
	}

	for _, asset := range release.Assets {
		if !strings.HasPrefix(asset.Name, bepInExAsset) {
			continue
		}

		archive, unpacked := path.Join(work, "loader.zip"), path.Join(work, "loader")
		if err := m.download(ctx, s.root, archive, File{Size: asset.Size, url: asset.URL}, &Install{}); err != nil {
			return err
		}
		if err := extract(ctx, s.root, archive, unpacked); err != nil {
			return err
		}

		if err := s.mkdir(dir); err != nil {
			return err
		}

		return s.merge(unpacked, dir)
	}

	return errors.New("BepInEx release has no Windows build")
}

// merge moves the files of a folder into another, without replacing any.
func (s *store) merge(from, to string) error {
	return fs.WalkDir(s.root.FS(), from, func(p string, d fs.DirEntry, err error) error {
		if err != nil || p == from {
			return err
		}

		target := path.Join(to, strings.TrimPrefix(p, from+"/"))
		if d.IsDir() {
			return s.mkdir(target)
		}

		if _, err := s.root.Lstat(target); !errors.Is(err, os.ErrNotExist) {
			return err
		}
		if err := s.root.Lchown(p, s.uid, s.gid); err != nil {
			return err
		}

		return s.root.Rename(p, target)
	})
}
