package mods

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

type library struct {
	t             *testing.T
	store, common string
}

// newLibrary makes a folder of Steam games holding these files.
func newLibrary(t *testing.T, files ...string) library {
	t.Helper()
	root := t.TempDir()
	l := library{t: t, store: filepath.Join(root, "store"), common: filepath.Join(root, "common")}
	for _, file := range files {
		l.write(filepath.Join(l.common, file))
	}
	return l
}

func (l library) write(file string) {
	l.t.Helper()
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		l.t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		l.t.Fatal(err)
	}
}

func (l library) link(appID, installDir string, mods ...string) (string, error) {
	args := []string{"-c", linkScript, "wisp-link-mods", l.store, l.common, "game", installDir}
	links, folders := steamGames[appID].links(filepath.Join(l.store, appID), mods)
	for _, link := range links {
		op := "link"
		if link.optional {
			op = "maybe"
		}
		args = append(args, op, link.path, link.target)
	}
	for _, folder := range folders {
		args = append(args, "prune", folder)
	}
	out, err := exec.Command("sh", args...).CombinedOutput()
	return string(out), err
}

func (l library) mustLink(appID, installDir string, mods ...string) {
	l.t.Helper()
	if out, err := l.link(appID, installDir, mods...); err != nil {
		l.t.Fatalf("%v: %s", err, out)
	}
}

func (l library) leadsTo(file, target string) bool {
	got, err := os.Readlink(filepath.Join(l.common, file))
	return err == nil && got == filepath.Join(l.store, target)
}

func (l library) has(file string) bool {
	_, err := os.Lstat(filepath.Join(l.common, file))
	return err == nil
}

func TestLinksFollowTheModsThatAreOn(t *testing.T) {
	const dicey = "861540"
	l := newLibrary(t, "Dicey Dungeons/mods/frogurt/_polymod_meta.json")
	if err := os.Symlink("/elsewhere", filepath.Join(l.common, "Dicey Dungeons/mods/mine")); err != nil {
		t.Fatal(err)
	}

	for range 2 {
		l.mustLink(dicey, "Dicey Dungeons", "one", "two")
	}
	if !l.leadsTo("Dicey Dungeons/mods/one", dicey+"/mods/one") || !l.leadsTo("Dicey Dungeons/mods/two", dicey+"/mods/two") {
		t.Error("a mod is not linked")
	}

	l.mustLink(dicey, "Dicey Dungeons", "two")
	if l.has("Dicey Dungeons/mods/one") {
		t.Error("the link of a mod nobody uses is still there")
	}

	l.mustLink(dicey, "Dicey Dungeons")
	if l.has("Dicey Dungeons/mods/two") {
		t.Error("the last link is still there")
	}
	if !l.has("Dicey Dungeons/mods/frogurt/_polymod_meta.json") || !l.has("Dicey Dungeons/mods/mine") {
		t.Error("something Wisp did not put there is gone")
	}
}

func TestModNamedLikeOneOfTheGame(t *testing.T) {
	l := newLibrary(t, "Dicey Dungeons/mods/frogurt/_polymod_meta.json")
	if out, err := l.link("861540", "Dicey Dungeons", "frogurt"); err == nil {
		t.Errorf("no error, printed %q", out)
	}
	if !l.has("Dicey Dungeons/mods/frogurt/_polymod_meta.json") {
		t.Error("the mod of the game was replaced")
	}
}

func TestUninstalledGameIsLeftAlone(t *testing.T) {
	l := newLibrary(t, "Another/game")
	l.mustLink("861540", "Dicey Dungeons", "one")
	if l.has("Dicey Dungeons") || l.has("mods") || l.has("Another/mods") {
		t.Error("made a folder for a game that is not there")
	}
}

func TestUnrealModsShareOneLink(t *testing.T) {
	const stellarBlade = "3489700"
	l := newLibrary(t, "StellarBlade/SB/Content/Paks/game.pak")
	l.mustLink(stellarBlade, "StellarBlade", "one", "two")
	if !l.leadsTo("StellarBlade/SB/Content/Paks/~mods/wisp", stellarBlade+"/SB/Content/Paks/~mods") {
		t.Error("the folder of mods is not linked")
	}
	if l.has("StellarBlade/SB/Content/Paks/~mods/one") {
		t.Error("a mod is linked twice")
	}
}

func TestBepInExLinks(t *testing.T) {
	const belowZero = "848450"
	t.Run("a game without it", func(t *testing.T) {
		l := newLibrary(t, "SubnauticaZero/SubnauticaZero.exe")
		// The player's own files, seen through the BepInEx link.
		l.write(filepath.Join(l.store, belowZero, "BepInEx/plugins/one/one.dll"))
		for range 2 {
			l.mustLink(belowZero, "SubnauticaZero", "one")
		}
		for _, name := range []string{"BepInEx", "winhttp.dll", "doorstop_config.ini"} {
			if !l.leadsTo("SubnauticaZero/"+name, belowZero+"/"+name) {
				t.Errorf("%s is not linked", name)
			}
		}
		if _, err := os.Lstat(filepath.Join(l.store, belowZero, "BepInEx/plugins/wisp")); err == nil {
			t.Error("the player's plugins link to themselves")
		}

		l.mustLink(belowZero, "SubnauticaZero")
		if l.has("SubnauticaZero/BepInEx") || l.has("SubnauticaZero/winhttp.dll") {
			t.Error("the loader stays without mods")
		}
	})

	t.Run("a game that has its own", func(t *testing.T) {
		l := newLibrary(t, "SubnauticaZero/winhttp.dll", "SubnauticaZero/doorstop_config.ini", "SubnauticaZero/BepInEx/plugins/mine.dll")
		l.mustLink(belowZero, "SubnauticaZero", "one")
		if !l.leadsTo("SubnauticaZero/BepInEx/plugins/wisp", belowZero+"/BepInEx/plugins") {
			t.Error("the player's plugins are not linked")
		}

		l.mustLink(belowZero, "SubnauticaZero")
		if l.has("SubnauticaZero/BepInEx/plugins/wisp") {
			t.Error("the link stays without mods")
		}
		if !l.has("SubnauticaZero/winhttp.dll") || !l.has("SubnauticaZero/BepInEx/plugins/mine.dll") {
			t.Error("a file of the game is gone")
		}
	})
}
