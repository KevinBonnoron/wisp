package migrations

import (
	"fmt"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

func libraryBeforeSharing(t *testing.T) *core.BaseApp {
	t.Helper()
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ClearBootstrap() })
	var list core.MigrationsList
	list.Copy(core.SystemMigrations)
	for _, migration := range core.AppMigrations.Items() {
		if migration.File < "1700000017" {
			list.Add(migration)
		}
	}
	if _, err := core.NewMigrationsRunner(app, list).Up(); err != nil {
		t.Fatal(err)
	}
	return app
}

func TestRepairShortcutArtwork(t *testing.T) {
	app := libraryBeforeSharing(t)
	for _, slug := range []string{"cemu", "eden", "eden-nx2", "steam", "retroarch"} {
		if _, err := app.DB().Insert("apps", dbx.Params{"id": slug, "slug": slug}).Execute(); err != nil {
			t.Fatal(err)
		}
	}

	const (
		wiiu    = `{"platform":"wiiu"}`
		switch1 = `{"platform":"switch"}`
		switch2 = `{"platform":"switch2"}`
		cached  = `[{"region":"eu","url":"/api/covers/wrong-system","backdropUrl":"/api/covers/wrong-game"}]`
		custom  = `[{"region":"wor","url":"/custom.png"}]`
		remote  = `[{"region":"wor","url":"https://media.screenscraper.fr/api2/mediaJeu.php?devid=test\u0026devpassword=synthetic\u0026systemeid=218"}]`
	)
	type fixture struct {
		slug, externalID, params, metadata, icons, wantMeta, wantIcons string
	}
	games := []fixture{
		{"cemu", "wiiu:Game.wua", `{}`, `{"crc32":"CAFE","nested":{"n":1}}`, cached, `{"crc32":"CAFE","nested":{"n":1},"platform":"wiiu"}`, ""},
		{"cemu", "wiiu:Other.wux", `{}`, wiiu, `[]`, wiiu, ""},
		{"cemu", "wiiu:Custom.wud", `{}`, `null`, custom, wiiu, custom},
		{"cemu", "wiiu:Mixed.wua", `{}`, `{}`, `[{"url":"/api/covers/stale"},{"region":"wor","url":"/custom.png","backdropUrl":"/api/covers/old"}]`, wiiu, custom},
		{"eden", "switch:Game.xci", `{}`, `{"platform":null,"sha1":"ABCD"}`, `[]`, `{"platform":"switch","sha1":"ABCD"}`, ""},
		{"eden", "0100000012340000", `{}`, switch1, cached, switch1, ""},
		{"eden-nx2", "0100000012340000", `{"SHORTCUT_PATH":"/roms/Game.nup"}`, `null`, `null`, switch1, ""},
		{"eden-nx2", "0400000012340000", `{"SHORTCUT_PATH":"/roms/Game.nsp"}`, `{}`, cached, switch2, ""},
		{"eden-nx2", "switch:Next.NUP", `{"SHORTCUT_PATH":"/roms/Next.NUP"}`, `{"platform":""}`, `[]`, switch2, ""},
		{"eden-nx2", "switch:First.nsp", `{"SHORTCUT_PATH":"/roms/First.nsp"}`, "", cached, switch1, ""},
		{"eden-nx2", "switch:Explicit.xci", `{}`, switch2, custom, switch2, custom},
		{"steam", "1", `{"STEAM_APPID":"1"}`, "", cached, "", cached},
		{"steam", "2", `{"STEAM_APPID":"2"}`, "", remote, "", ""},
		{"retroarch", "snes:Local", `{}`, `{"platform":"snes"}`, cached, `{"platform":"snes"}`, cached},
		{"retroarch", "snes:Miss", `{}`, "", `[]`, "", `[]`},
		{"retroarch", "snes:Remote", `{}`, "", `[{"url":"https://MEDIA.SCREENSCRAPER.FR/game.png"}]`, "", ""},
		{"retroarch", "snes:Custom", `{}`, "", `[{"region":"wor","url":"/custom.png","backdropUrl":"https://example.org/api2/mediaJeu.php?media=ss"}]`, "", custom},
		{"retroarch", "snes:Sensitive", `{}`, "", `[{"url":"https://example.org/game.jpg?devpassword=synthetic"}]`, "", ""},
	}
	for i := range 14 {
		game := fixture{slug: "cemu", externalID: fmt.Sprintf("00050000%08x", i), params: fmt.Sprintf(`{"SHORTCUT_PATH":"/roms/Game%d.wua"}`, i), wantMeta: wiiu}
		if i == 13 {
			game.icons = remote
		}
		games = append(games, game)
	}
	for i, g := range games {
		_, err := app.DB().NewQuery(`INSERT INTO app_shortcuts (id, app, user, externalId, name, launchParams, metadata, iconUrls, hidden)
			VALUES ({:id}, {:app}, 'player', {:external}, 'Game', {:params}, nullif({:meta}, ''), nullif({:icons}, ''), 1)`).Bind(dbx.Params{
			"id": fmt.Sprint(i), "app": g.slug, "external": g.externalID, "params": g.params, "meta": g.metadata, "icons": g.icons,
		}).Execute()
		if err != nil {
			t.Fatal(err)
		}
	}
	for pass := range 2 {
		if err := app.RunInTransaction(repairShortcutArtwork); err != nil {
			t.Fatal(err)
		}
		for i, g := range games {
			var matches int
			err := app.DB().NewQuery(`SELECT count(*) FROM app_shortcuts WHERE id = {:id} AND externalId = {:external}
				AND launchParams = {:params} AND hidden = 1 AND metadata IS nullif({:meta}, '') AND iconUrls IS nullif({:icons}, '')`).Bind(dbx.Params{
				"id": fmt.Sprint(i), "external": g.externalID, "params": g.params, "meta": g.wantMeta, "icons": g.wantIcons,
			}).Row(&matches)
			if err != nil {
				t.Fatal(err)
			}
			if matches != 1 {
				t.Errorf("pass %d: unexpected repair for %s / %s", pass+1, g.slug, g.externalID)
			}
		}
	}
}
