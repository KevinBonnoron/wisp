package sessions

import (
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/config"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
	"github.com/KevinBonnoron/wisp/internal/shortcuts/libraryfile"
	_ "github.com/KevinBonnoron/wisp/migrations"
)

func newCatalogTestDB(t *testing.T) core.App {
	t.Helper()
	pb := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := pb.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pb.ClearBootstrap() })
	if err := pb.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	return pb
}

func TestSharedLibraryProfiles(t *testing.T) {
	dir := t.TempDir()
	pb := newCatalogTestDB(t)
	registry := shortcuts.NewRegistry()
	registry.Register(libraryfile.New())
	m := &Manager{pb: pb, cfg: config.Config{DataRoot: dir}, hostDataRoot: "/host/wisp", logger: slog.Default(),
		catalog: catalog.NewManager(pb, nil, dir), shortcuts: shortcuts.NewManager(pb, registry, nil, nil)}
	newRecord := func(name string) *core.Record {
		t.Helper()
		col, err := pb.FindCollectionByNameOrId(name)
		if err != nil {
			t.Fatal(err)
		}
		return core.NewRecord(col)
	}
	save := func(rec *core.Record) {
		t.Helper()
		if err := pb.Save(rec); err != nil {
			t.Fatal(err)
		}
	}
	user := func(name string) *core.Record {
		profile := newRecord("users")
		profile.SetEmail(name + "@example.com")
		profile.SetPassword("test-passphrase")
		profile.Set("role", "player")
		save(profile)
		return profile
	}
	install := func(slug string) *core.Record {
		app := newRecord("apps")
		app.Set("slug", slug)
		app.Set("catalogSource", catalog.BuiltinSourceURL)
		if err := m.PinInstall(t.Context(), app); err != nil {
			t.Fatal(err)
		}
		save(app)
		return app
	}
	write := func(p, data string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(data), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	one := user("one")
	app := install("cemu")
	app.Set("spec", catalog.Overrides{Volumes: []catalog.Volume{
		{ID: "roms", HostPath: "/mnt/md0/roms", ContainerPath: "/roms", Scope: "shared", Mode: "ro"},
	}})
	save(app)
	spec, err := m.readSpec(app)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := m.readShortcutsFeature(app)
	if err != nil || cfg == nil {
		t.Fatalf("shortcuts: %v", err)
	}
	manifest, err := m.resolveContainerPath(app, one, cfg.ContainerPath)
	if err != nil {
		t.Fatal(err)
	}
	if spec.Container.Env["WISP_LIBRARY_OUTPUT"] != cfg.ContainerPath || filepath.Dir(spec.Container.Env["WISP_LIBRARY_CACHE"]) != filepath.Dir(cfg.ContainerPath) {
		t.Fatal("scanner and watcher do not share the same library")
	}
	scan := func(profile *core.Record) {
		t.Helper()
		key := shortcuts.WatchKey{UserID: profile.Id, AppID: app.Id}
		if err := m.shortcuts.Scan(key, manifest, *cfg); err != nil {
			t.Fatal(err)
		}
	}
	game := func() *core.Record {
		t.Helper()
		games, err := pb.FindAllRecords("app_shortcuts")
		if err != nil || len(games) != 1 || games[0].GetString("user") != "" {
			t.Fatalf("expected one common shortcut, got %v, %v", games, err)
		}
		return games[0]
	}
	const initial = `{"shortcuts":[{"name":"Game","externalId":"wiiu:Game.wua","launchParams":{"SHORTCUT_PATH":"/roms/Game.wua","EXTRA":"private"}}]}`
	write(manifest, initial)
	scan(one)
	first := game()
	if first.GetString("launchParams") != `{"LAUNCHER":"cemu","SHORTCUT_PATH":"/roms/Game.wua"}` {
		t.Fatalf("unsafe launch parameters: %s", first.GetString("launchParams"))
	}
	if err := m.shortcuts.SetHidden(first, one.Id, true); err != nil {
		t.Fatal(err)
	}
	if err := m.shortcuts.MarkLaunched(first, one.Id); err != nil {
		t.Fatal(err)
	}

	two := user("two")
	if _, err := m.shortcuts.LoadShortcut(first.Id, two.Id); err != nil {
		t.Fatalf("new profile cannot launch the shared game: %v", err)
	}
	for _, profile := range []*core.Record{one, two} {
		binds, err := m.buildBinds(spec, profile)
		if err != nil || !slices.Contains(binds, "/mnt/md0/roms:/roms:ro") ||
			!slices.Contains(binds, "/host/wisp/users/"+profile.Id+"/cemu:/config:rw") ||
			!slices.Contains(binds, "/host/wisp/libraries/"+app.Id+":"+libraryMount+":rw") {
			t.Fatalf("wrong shared and private volumes: %v, %v", binds, err)
		}
	}
	write(manifest, `{"shortcuts":[{"name":"Title","externalId":"0005000012345678","launchParams":{"SHORTCUT_PATH":"/roms/Game.wua"},"metadata":{"platform":"wiiu","crc32":"ABCD"}}]}`)
	scan(two)
	write(manifest, initial)
	scan(one)
	if err := os.Remove(manifest); err != nil {
		t.Fatal(err)
	}
	scan(two)
	kept := game()
	if kept.Id != first.Id || kept.GetString("externalId") != "0005000012345678" || kept.GetString("name") != "Title" || kept.GetString("metadata") != `{"crc32":"ABCD","platform":"wiiu"}` {
		t.Fatalf("lost shared metadata: %v", kept.PublicExport())
	}
	prefs, err := pb.FindAllRecords("shortcut_preferences")
	if err != nil || len(prefs) != 1 || prefs[0].GetString("shortcut") != first.Id || prefs[0].GetString("user") != one.Id || !prefs[0].GetBool("hidden") || prefs[0].GetDateTime("lastLaunchedAt").IsZero() {
		t.Fatalf("lost or shared personal settings: %v, %v", prefs, err)
	}

	write(manifest, `{"shortcuts":[]}`)
	scan(two)
	for _, name := range []string{"app_shortcuts", "shortcut_preferences"} {
		if n, err := pb.CountRecords(name); err != nil || n != 0 {
			t.Errorf("%s retained deleted game: %d, %v", name, n, err)
		}
	}

	private := install("recomplauncher")
	if err := m.rescanShortcuts(private, one); err != nil {
		t.Fatal(err)
	}
	write(filepath.Join(dir, "users", one.Id, "recomplauncher/.local/share/wisp/library.json"), `{"shortcuts":[{"name":"Mine","externalId":"one","launchParams":{"RECOMP_GAME":"one"}}]}`)
	m.shortcuts.Stop(shortcuts.WatchKey{UserID: one.Id, AppID: private.Id})
	games, err := pb.FindAllRecords("app_shortcuts")
	if err != nil || len(games) != 1 || games[0].GetString("user") != one.Id {
		t.Fatalf("expected one private installation, got %v, %v", games, err)
	}
	if _, err := m.shortcuts.LoadShortcut(games[0].Id, two.Id); err != shortcuts.ErrShortcutNotFound {
		t.Fatalf("another profile accessed a private game: %v", err)
	}
}
