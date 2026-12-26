package shortcuts

import (
	"slices"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	_ "github.com/pocketbase/pocketbase/migrations"
)

func TestMissingArtwork(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { app.ClearBootstrap() })
	games := core.NewBaseCollection(collectionShortcuts)
	games.Fields.Add(&core.JSONField{Name: "metadata"}, &core.JSONField{Name: "launchParams"}, &core.JSONField{Name: "iconUrls"})
	if err := app.Save(games); err != nil {
		t.Fatal(err)
	}
	insert := func(params, icons string) string {
		t.Helper()
		rec := core.NewRecord(games)
		rec.Set("launchParams", params)
		rec.Set("metadata", `{"platform":"3ds"}`)
		rec.Set("iconUrls", icons)
		if err := app.Save(rec); err != nil {
			t.Fatal(err)
		}
		return rec.Id
	}
	const rom = `{"LAUNCHER":"azahar","SHORTCUT_PATH":"/roms/Bravely Default.3ds"}`
	const legacy = `[{"region":"eu","url":"/api/covers/legacy"}]`
	want := []string{insert(rom, legacy), insert(rom, "null")}
	insert(rom, `[{"region":"eu","url":"/api/covers/one","backdropUrl":"/api/covers/wide"}]`)
	insert(rom, `[{"region":"us","url":"/api/covers/two","backdropUrl":""}]`)
	insert(rom, "[]")
	insert(`{"STEAM_APPID":"100"}`, legacy)
	m := NewManager(app, nil, nil, nil)
	got, err := m.missingArtwork()
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("startup artwork queue: got %v; want only unchecked ROMs %v", got, want)
	}
}
