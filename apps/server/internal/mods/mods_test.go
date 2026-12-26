package mods

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

const titleID = "01007EF00011E000"

func newStore(t *testing.T, layoutName, target string) *store {
	t.Helper()
	root, err := os.OpenRoot(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { root.Close() })
	return &store{root: root, uid: os.Getuid(), gid: os.Getgid(), layout: layouts[layoutName], titleID: titleID, target: target}
}

func installZip(t *testing.T, s *store, name string, files map[string]string) error {
	t.Helper()
	return installFile(t, s, 2, name, files)
}

func installFile(t *testing.T, s *store, fileID int, name string, files map[string]string) error {
	t.Helper()
	if err := s.root.RemoveAll(tmpDir); err != nil {
		t.Fatal(err)
	}
	if err := s.mkdir(tmpDir); err != nil {
		t.Fatal(err)
	}
	f, err := s.root.Create(tmpDir + "/archive")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	w := zip.NewWriter(f)
	for name, content := range files {
		entry, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := entry.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return s.install(context.Background(), tmpDir, name, origin{FileID: fileID})
}

func mustList(t *testing.T, s *store) []Mod {
	t.Helper()
	mods, err := s.list()
	if err != nil {
		t.Fatal(err)
	}
	return mods
}

func exists(s *store, name string) bool {
	_, err := s.root.Stat(name)
	return err == nil
}

func TestCemuImportBeforeAndAfterTitleScan(t *testing.T) {
	f := feature{Layout: "cemu-graphic-pack"}
	col := core.NewBaseCollection("app_shortcuts")
	col.Fields.Add(&core.TextField{Name: "externalId"})
	rec := core.NewRecord(col)
	rec.Id = "shortcut"
	rec.Set("externalId", "wiiu:Unlisted.wux")
	id := modTitle(f, rec)
	if id != "cemu-shortcut" {
		t.Fatalf("wrong storage key: %q", id)
	}
	s := newStore(t, f.Layout, "graphicPacks")
	s.titleID = id
	if err := installZip(t, s, "Pack", map[string]string{"rules.txt": "[Definition]\n"}); err != nil {
		t.Fatal(err)
	}
	rec.Set("externalId", "000500001019e600")
	scanned := modTitle(f, rec)
	if scanned != "000500001019E600" {
		t.Fatalf("wrong scanned title: %q", scanned)
	}
	g := game{titleID: scanned, cemuKey: id, target: s.target, layout: s.layout}
	g.volume.Root = s.root.Name()
	after, err := g.open()
	if err != nil {
		t.Fatal(err)
	}
	defer after.root.Close()
	if mods := mustList(t, after); len(mods) != 1 || mods[0].Name != "Pack" {
		t.Fatalf("lost mod: %+v", mods)
	}
}

func TestModdableDoesNotRequireAGameBananaMatch(t *testing.T) {
	col := core.NewBaseCollection("app_shortcuts")
	col.Fields.Add(&core.TextField{Name: "externalId"})
	rec := core.NewRecord(col)
	rec.Id = "shortcut"
	m := &Manager{}
	for _, tc := range []struct {
		layout, externalID string
		want               bool
	}{
		{"layeredfs", "01001234aaaab000", true},
		{"layeredfs", "04001234aaaab000", true},
		{"layeredfs", "wiiu:Game.wua", false},
		{"layeredfs", "switch:Game.nsp", false},
		{"layeredfs", "01001234aaaaz000", false},
		{"layeredfs", "01001234aaaa/../", false},
		{"cemu-graphic-pack", "wiiu:Game.wua", true},
		{"cemu-graphic-pack", "wiiu:", false},
		{"cemu-graphic-pack", "0005000010123456", true},
	} {
		rec.Set("externalId", tc.externalID)
		if m.moddable(feature{Layout: tc.layout}, nil, rec) != tc.want {
			t.Errorf("%s %q: want moddable=%t", tc.layout, tc.externalID, tc.want)
		}
	}
}

func TestGameBananaMatchesOnlyUniqueEditions(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		q := r.URL.Query()
		if r.URL.Path != "/Util/Search/Results" || q.Get("_sModelName") != "Game" || q.Get("_sSearchString") != "Racers & Co." {
			t.Errorf("unexpected game query: %s", r.URL)
		}
		fmt.Fprint(w, `{"_aRecords":[
			{"_idRow":1,"_sName":"Racers & Co. Deluxe"},
			{"_idRow":6,"_sName":"Racers & CoSwitch"},
			{"_idRow":2,"_sName":"Racers & Co. (Switch)"},
			{"_idRow":3,"_sName":"Racers & Co (Wii U)"},
			{"_idRow":4,"_sName":"Racers & Co. (Nintendo Switch 2)"},
			{"_idRow":5,"_sName":"Racers & Co. (Switch 2)"}
		]}`)
	}))
	defer server.Close()
	m := &Manager{source: &gameBanana{api: server.URL, http: server.Client()}}
	col := core.NewBaseCollection("app_shortcuts")
	col.Fields.Add(&core.TextField{Name: "name"}, &core.JSONField{Name: "metadata"})
	rec := core.NewRecord(col)
	rec.Set("name", "Racers & Co.")
	for platform, want := range map[string]int{"switch": 2, "wiiu": 3, "switch2": 0} {
		rec.Set("metadata", map[string]string{"platform": platform})
		for range 2 {
			id, err := m.gameID(t.Context(), game{}, rec)
			if err != nil || id != want {
				t.Errorf("%s: got (%d, %v), want %d", platform, id, err, want)
			}
		}
	}
	if requests != 3 {
		t.Errorf("expected matches and misses to be cached, got %d requests", requests)
	}
}

func TestGameBananaIgnoresOtherEditionsAndRetriesSourceErrors(t *testing.T) {
	requests := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if requests == 1 {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		fmt.Fprint(w, `{"_aRecords":[
			{"_idRow":1,"_sName":"Racers 2 (Switch)"},
			{"_idRow":2,"_sName":"Racers 2 Deluxe"},
			{"_idRow":3,"_sName":"Racers 2"},
			{"_idRow":4,"_sName":"Racers (Switch)"}
		]}`)
	}))
	defer server.Close()
	source := &gameBanana{api: server.URL, http: server.Client()}
	if _, err := source.resolveGame(t.Context(), "Racers 2", "wiiu"); !errors.Is(err, ErrSource) {
		t.Fatalf("expected source error, got %v", err)
	}
	for name, want := range map[string]int{"Racers 2": 3, "Racers": 0} {
		if id, err := source.resolveGame(t.Context(), name, "wiiu"); err != nil || id != want {
			t.Errorf("got (%d, %v) for %q, want %d", id, err, name, want)
		}
	}
}

func TestModTogglesInAndOutOfTheEmulatorFolder(t *testing.T) {
	s := newStore(t, "layeredfs", "eden/load/"+titleID)
	if err := installZip(t, s, "Linkle: 2/3", map[string]string{"atmosphere/contents/" + titleID + "/RomFS/Actor/a.pack": "x"}); err != nil {
		t.Fatal(err)
	}

	mods := mustList(t, s)
	if len(mods) != 1 || !mods[0].Enabled || mods[0].Name != "Linkle: 2/3" {
		t.Fatalf("after install: %+v", mods)
	}
	id := mods[0].ID
	file := s.target + "/" + id + "/romfs/Actor/a.pack"
	if !exists(s, file) {
		t.Fatalf("%s is missing", file)
	}

	if err := s.setEnabled(id, false); err != nil {
		t.Fatal(err)
	}
	if exists(s, s.target+"/"+id) {
		t.Error("the emulator still sees a disabled mod")
	}
	if mods := mustList(t, s); len(mods) != 1 || mods[0].Enabled {
		t.Errorf("after disabling: %+v", mods)
	}

	if err := s.setEnabled(id, true); err != nil {
		t.Fatal(err)
	}
	if !exists(s, file) {
		t.Error("enabling did not bring the files back")
	}

	if err := s.remove(id); err != nil {
		t.Fatal(err)
	}
	if mods := mustList(t, s); len(mods) != 0 || exists(s, s.target+"/"+id) {
		t.Errorf("after removing: %+v", mods)
	}
}

func TestLayeredFSUsesOnlyTheGamesOwnDLCFolders(t *testing.T) {
	const base = "0100123412348000"
	const dlc = "0100123412349001"
	s := newStore(t, "layeredfs", "load/"+base)
	s.titleID = base
	if err := installFile(t, s, 1, "Pack", map[string]string{"contents/" + dlc + "/romfs/data": "dlc"}); err != nil {
		t.Fatal(err)
	}
	if err := installFile(t, s, 2, "Pack", map[string]string{"romfs/data": "base"}); err != nil {
		t.Fatal(err)
	}
	if !exists(s, "load/"+dlc+"/Pack/romfs/data") || !exists(s, "load/"+base+"/Pack (2)/romfs/data") {
		t.Fatal("base and DLC mods did not get separate folders and unique IDs")
	}
	if err := s.setEnabled("Pack", false); err != nil {
		t.Fatal(err)
	}
	if exists(s, "load/"+dlc+"/Pack") {
		t.Fatal("DLC mod still enabled")
	}
	if err := s.setEnabled("Pack", true); err != nil {
		t.Fatal(err)
	}
	if !exists(s, "load/"+dlc+"/Pack/romfs/data") {
		t.Fatal("DLC mod lost its load folder")
	}
	if err := s.remove("Pack"); err != nil {
		t.Fatal(err)
	}
	if mods := mustList(t, s); len(mods) != 1 || mods[0].ID != "Pack (2)" {
		t.Fatalf("wrong mod removed: %+v", mods)
	}
	if err := installFile(t, s, 3, "Foreign", map[string]string{"contents/010012341234B001/romfs/data": "other"}); err != nil {
		t.Fatal(err)
	}
	if exists(s, "load/010012341234B001") {
		t.Fatal("archive redirected installation to an unrelated title")
	}
}

func TestVariantsAreInstalledTurnedOff(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	err := installZip(t, s, "Hat", map[string]string{
		"Hat/Red/contents/" + titleID + "/romfs/a":  "r",
		"Hat/Blue/contents/" + titleID + "/romfs/a": "b",
	})
	if err != nil {
		t.Fatal(err)
	}

	var names []string
	for _, mod := range mustList(t, s) {
		names = append(names, mod.Name)
		if mod.Enabled {
			t.Errorf("%s is on", mod.Name)
		}
	}
	if want := []string{"Hat - Blue", "Hat - Red"}; !slices.Equal(names, want) {
		t.Errorf("names = %q, want %q", names, want)
	}
}

func TestSameNameDoesNotOverwriteAParkedMod(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	for i, content := range []string{"first", "second"} {
		if err := installFile(t, s, i+1, "Same", map[string]string{"romfs/a": content}); err != nil {
			t.Fatal(err)
		}
		if err := s.setEnabled("Same", false); err != nil {
			t.Fatal(err)
		}
	}

	mods := mustList(t, s)
	if len(mods) != 2 {
		t.Fatalf("mods = %+v", mods)
	}
	for _, mod := range mods {
		if err := s.setEnabled(mod.ID, true); err != nil {
			t.Errorf("enable %s: %v", mod.ID, err)
		}
	}
}

func TestInstallingTheSameFileAgainReplacesIt(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	for _, file := range []string{"old", "new"} {
		if err := installZip(t, s, "Mod", map[string]string{"romfs/" + file: "x"}); err != nil {
			t.Fatal(err)
		}
	}

	if mods := mustList(t, s); len(mods) != 1 {
		t.Fatalf("mods = %+v", mods)
	}
	if exists(s, "load/Mod/romfs/old") || !exists(s, "load/Mod/romfs/new") {
		t.Error("the files of the first install are still there")
	}
}

func TestCemuPacks(t *testing.T) {
	s := newStore(t, "cemu-graphic-pack", "graphicPacks")
	rules := "\ufeff[Definition]\r\ntitleIds = 00050000101C9500\r\ndefault = false\r\nversion = 7\r\n[Preset]\r\ndefault = 0\r\n"
	if err := installZip(t, s, "Pack", map[string]string{"Wrapper/Rules.txt": rules, "Wrapper/content/a": "x"}); err != nil {
		t.Fatal(err)
	}

	got, err := s.root.ReadFile("graphicPacks/Pack/rules.txt")
	if err != nil {
		t.Fatal(err)
	}
	want := "\ufeff[Definition]\r\ndefault = 1\ntitleIds = 00050000101C9500\r\nversion = 7\r\n[Preset]\r\ndefault = 0\r\n"
	if string(got) != want {
		t.Errorf("rules.txt = %q, want %q", got, want)
	}

	other := *s
	other.titleID = "00050000101C9400"
	if mods := mustList(t, &other); len(mods) != 0 {
		t.Errorf("another game lists the pack: %+v", mods)
	}
}

func TestArchiveCannotWriteOutsideItsFolder(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	if err := installZip(t, s, "Evil", map[string]string{"../../../../escaped": "x", `..\..\escaped`: "x", "romfs/a": "x"}); err != nil {
		t.Fatal(err)
	}
	if exists(s, "escaped") || exists(s, ".wisp/escaped") || exists(s, "load/escaped") {
		t.Error("an entry escaped the archive")
	}
}

func TestTargetSymlinkCannotLeaveTheUserFolder(t *testing.T) {
	s := newStore(t, "layeredfs", "load/"+titleID)
	outside := t.TempDir()
	if err := os.Symlink(outside, filepath.Join(s.root.Name(), "load")); err != nil {
		t.Fatal(err)
	}
	if err := installZip(t, s, "Mod", map[string]string{"romfs/a": "x"}); err == nil {
		t.Error("installed through a symlink")
	}
	if entries, _ := os.ReadDir(outside); len(entries) != 0 {
		t.Errorf("wrote outside: %v", entries)
	}
}

func TestArchiveWithoutAMod(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	if err := installZip(t, s, "Readme", map[string]string{"readme.txt": "x"}); !errors.Is(err, ErrUnusableArchive) {
		t.Errorf("err = %v, want ErrUnusableArchive", err)
	}
	if mods := mustList(t, s); len(mods) != 0 {
		t.Errorf("mods = %+v", mods)
	}
}

func TestSteamModFolders(t *testing.T) {
	for name, tc := range map[string]struct {
		appID  string
		files  map[string]string
		folder string
	}{
		"keeps the name the game knows": {"379430", map[string]string{"My Mod v1/betterui/mod.manifest": "x"}, "betterui"},
		"names a bare archive":          {"262060", map[string]string{"project.xml": "x"}, "Mod"},
		"finds paks":                    {"1903340", map[string]string{"~mods/a_P.pak": "x", "~mods/a_P.ucas": "x"}, "Mod"},
		"keeps the plugin's files":      {"264710", map[string]string{"BepInEx/plugins/quick.dll": "x", "BepInEx/plugins/lang/en.json": "x"}, "Mod"},
	} {
		t.Run(name, func(t *testing.T) {
			game := steamGames[tc.appID]
			s := newStore(t, "", "Game/"+game.subdir)
			s.layout = game.layout
			if err := installZip(t, s, "Mod", tc.files); err != nil {
				t.Fatal(err)
			}
			if mods := mustList(t, s); len(mods) != 1 || mods[0].ID != tc.folder || !mods[0].Enabled {
				t.Errorf("mods = %+v, want folder %q", mods, tc.folder)
			}
		})
	}
}

func TestDiceyDungeonsFolderNames(t *testing.T) {
	s := newStore(t, "", "mods")
	s.layout = polymod
	for i, archive := range []map[string]string{
		{"_polymod_meta.json": "{}"},
		{"My-Mod v2/_polymod_meta.json": "{}"},
		{"other/my_mod_v2/_polymod_meta.json": "{}"},
	} {
		if err := installFile(t, s, i+1, "Été: Deluxe!", archive); err != nil {
			t.Fatal(err)
		}
	}

	var folders []string
	for _, mod := range mustList(t, s) {
		folders = append(folders, mod.ID)
	}
	slices.Sort(folders)
	if want := []string{"my_mod_v2", "my_mod_v2_2", "t_deluxe"}; !slices.Equal(folders, want) {
		t.Errorf("folders = %q, want %q", folders, want)
	}
}

func TestModsOfAnotherLoaderAreRefused(t *testing.T) {
	for name, tc := range map[string]struct {
		layout layout
		files  map[string]string
	}{
		"UE4SS":       {unrealPaks, map[string]string{"SB/Content/Paks/LogicMods/a.pak": "x"}},
		"QModManager": {bepInExPlugin, map[string]string{"QuickSlots/QuickSlots.dll": "x", "QuickSlots/mod.json": "{}"}},
	} {
		t.Run(name, func(t *testing.T) {
			s := newStore(t, "", "mods")
			s.layout = tc.layout
			if err := installZip(t, s, "Mod", tc.files); !errors.Is(err, ErrUnusableArchive) {
				t.Errorf("err = %v, want ErrUnusableArchive", err)
			}
		})
	}
}

func TestBepInExIsAddedOnceWithoutReplacingFiles(t *testing.T) {
	var loader bytes.Buffer
	w := zip.NewWriter(&loader)
	for _, name := range []string{"winhttp.dll", "BepInEx/core/BepInEx.dll", "changelog.txt"} {
		if _, err := w.Create(name); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}

	requests := 0
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests++
		if r.URL.Path == "/loader.zip" {
			_, _ = w.Write(loader.Bytes())
			return
		}
		_, _ = fmt.Fprintf(w, `{"assets":[{"name":"BepInEx_linux_x64_5.zip","browser_download_url":"%[1]s/linux"},{"name":"BepInEx_win_x64_5.zip","browser_download_url":"%[1]s/loader.zip"}]}`, server.URL)
	}))
	defer server.Close()

	s := newStore(t, "", "Game/BepInEx/plugins")
	for _, dir := range []string{"Game/BepInEx/config", tmpDir} {
		if err := s.mkdir(dir); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.root.WriteFile("Game/changelog.txt", []byte("the game's own"), 0o644); err != nil {
		t.Fatal(err)
	}

	m := &Manager{source: &gameBanana{http: server.Client(), stall: time.Minute}, bepInExRelease: server.URL}
	for _, dir := range []string{"Game", "Game", "first/mod"} {
		if err := m.installBepInEx(context.Background(), s, tmpDir, dir); err != nil {
			t.Fatal(err)
		}
		if !exists(s, dir+"/winhttp.dll") || !exists(s, dir+"/BepInEx/core/BepInEx.dll") {
			t.Errorf("the loader is missing from %s", dir)
		}
	}
	if data, _ := s.root.ReadFile("Game/changelog.txt"); string(data) != "the game's own" {
		t.Error("a file of the game was replaced")
	}
	if requests != 4 {
		t.Errorf("%d requests, want 4: the loader is downloaded once per folder", requests)
	}
}

func TestSilentDownloadIsGivenUp(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("start"))
		w.(http.Flusher).Flush()
		<-r.Context().Done()
	}))
	defer server.Close()

	s := newStore(t, "layeredfs", "load")
	m := &Manager{source: &gameBanana{http: server.Client(), stall: 50 * time.Millisecond}}
	in := &Install{}
	err := m.download(context.Background(), s.root, "archive", File{Size: 10, url: server.URL}, in)
	if !errors.Is(err, ErrSource) {
		t.Errorf("err = %v, want ErrSource", err)
	}
	if in.Stage != "downloading" || in.Downloaded != 5 || in.Total != 10 {
		t.Errorf("expected 5 of 10 bytes before the stall, got %+v", in)
	}
}

func TestInterruptedModDownload(t *testing.T) {
	for _, tc := range []struct {
		name, etag, contentRange string
		status                   int
		want                     string
	}{
		{"continued", `"v1"`, "bytes 5-9/10", 206, "firstother"},
		{"restarted", `"v1"`, "", 200, "first"},
		{"changed", `"v2"`, "bytes 5-9/10", 206, "first"},
		{"wrong offset", `"v1"`, "bytes 0-4/10", 206, "first"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Range") == "" {
					w.Header().Set("Accept-Ranges", "bytes")
					w.Header().Set("ETag", `"v1"`)
					w.Header().Set("Content-Length", "10")
					fmt.Fprint(w, "first")
					return
				}
				if r.Header.Get("Range") != "bytes=5-" || r.Header.Get("If-Range") != `"v1"` {
					t.Errorf("unsafe range request: %v", r.Header)
				}
				w.Header().Set("ETag", tc.etag)
				w.Header().Set("Content-Range", tc.contentRange)
				w.WriteHeader(tc.status)
				fmt.Fprint(w, "other")
			}))
			defer server.Close()

			s := newStore(t, "layeredfs", "load")
			m := NewManager(nil, nil, slog.Default())
			in := &Install{ModID: 1, FileID: 2}
			err := m.download(t.Context(), s.root, "archive", File{url: server.URL}, in)
			if len(tc.want) == 10 && err != nil || len(tc.want) < 10 && !errors.Is(err, ErrSource) {
				t.Fatalf("unexpected download result: %v", err)
			}
			got, err := s.root.ReadFile("archive")
			if err != nil || string(got) != tc.want || in.Downloaded != int64(len(tc.want)) || in.Total != 10 {
				t.Fatalf("archive = %q, err = %v, progress = %+v", got, err, in)
			}
		})
	}
}

func TestDownloadSize(t *testing.T) {
	for _, tc := range []struct {
		name    string
		chunked bool
		want    int64
	}{
		{"HTTP length without catalog size", false, 5},
		{"unknown size", true, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tc.chunked {
					w.(http.Flusher).Flush()
				}
				_, _ = w.Write([]byte("start"))
			}))
			defer server.Close()
			s := newStore(t, "layeredfs", "load")
			m := &Manager{source: &gameBanana{http: server.Client(), stall: time.Second}}
			in := &Install{}
			if err := m.download(t.Context(), s.root, "archive", File{url: server.URL}, in); err != nil {
				t.Fatal(err)
			}
			if in.Downloaded != 5 || in.Total != tc.want {
				t.Fatalf("got %+v, want 5 bytes with total %d", in, tc.want)
			}
		})
	}
}

func TestUnknownModIsNotFound(t *testing.T) {
	s := newStore(t, "layeredfs", "load")
	if err := s.mkdir("load/save"); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"..", ".", "", "save"} {
		if err := s.remove(id); !errors.Is(err, ErrModNotFound) {
			t.Errorf("remove(%q) = %v", id, err)
		}
	}
	if !exists(s, "load/save") {
		t.Error("removed a folder that is not a mod of ours")
	}
}
