package migrations

import (
	"maps"
	"testing"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func TestSharedShortcutMigration(t *testing.T) {
	app := libraryBeforeSharing(t)
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		t.Fatal(err)
	}
	player := func(email string) *core.Record {
		t.Helper()
		user := core.NewRecord(users)
		user.Set("email", email)
		user.Set("role", "player")
		if err := app.SaveNoValidate(user); err != nil {
			t.Fatal(err)
		}
		return user
	}
	alice, bob, cara := player("alice@example.org"), player("bob@example.org"), player("cara@example.org")
	for _, slug := range []string{"cemu", "eden", "steam"} {
		if _, err := app.DB().Insert("apps", dbx.Params{"id": slug, "slug": slug, "catalogSource": catalog.BuiltinSourceURL}).Execute(); err != nil {
			t.Fatal(err)
		}
	}
	const (
		earlier = "2026-01-02 03:04:05.000Z"
		later   = "2026-04-05 06:07:08.000Z"
		cemu    = `{"SHORTCUT_PATH":"/roms/Game.wua","LAUNCHER":"other","EXTRA":"private"}`
		eden    = `{"SHORTCUT_PATH":"/roms/Game.nsp"}`
	)
	for _, g := range []struct {
		id, slug, user, external, params, metadata, icons, last string
		hidden                                                  bool
	}{
		{"alicegame", "cemu", alice.Id, "wiiu:Game.wua", cemu, `{"crc32":"CAFE"}`, `[{"region":"eu","url":"/eu.png","backdropUrl":"/back.png"}]`, earlier, true},
		{"bobgame", "cemu", bob.Id, "0005000012345678", cemu, `{"platform":"wiiu","sha1":"ABCD"}`, `[{"region":"us","url":"/us.png"}]`, later, false},
		{"caragame", "cemu", cara.Id, "wiiu:Game.wua", `{"SHORTCUT_PATH":"/roms/old/Game.wua"}`, `null`, `[]`, "", false},
		{"fallback", "eden", alice.Id, "switch:Game.nsp", eden, `{}`, `[]`, later, true},
		{"canonical", "eden", alice.Id, "0100000012340000", eden, `{}`, `null`, earlier, false},
		{"steamgame", "steam", alice.Id, "42", `{"STEAM_APPID":"42"}`, `{}`, `null`, earlier, true},
	} {
		_, err := app.DB().Insert("app_shortcuts", dbx.Params{
			"id": g.id, "user": g.user, "app": g.slug, "externalId": g.external, "name": "Game", "launchParams": g.params,
			"hidden": g.hidden, "lastLaunchedAt": g.last, "metadata": g.metadata, "iconUrls": g.icons,
		}).Execute()
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	game := func(slug string) *core.Record {
		t.Helper()
		games, err := app.FindAllRecords("app_shortcuts", dbx.HashExp{"app": slug})
		if err != nil || len(games) != 1 {
			t.Fatalf("%s: %d games, err=%v", slug, len(games), err)
		}
		return games[0]
	}
	shared, private := game("cemu"), game("steam")
	if shared.Id != "bobgame" || shared.GetString("user") != "" || shared.GetString("externalId") != "0005000012345678" {
		t.Fatal("did not retain the canonical shared Cemu shortcut")
	}
	if sw := game("eden"); sw.Id != "canonical" || sw.GetString("user") != "" {
		t.Fatal("did not collapse the same player's Switch aliases")
	}
	if private.Id != "steamgame" || private.GetString("user") != alice.Id {
		t.Fatal("Steam game changed ownership")
	}
	var params, meta map[string]string
	var icons []shortcuts.IconURL
	if shared.UnmarshalJSONField("launchParams", &params) != nil || !maps.Equal(params, map[string]string{"LAUNCHER": "cemu", "SHORTCUT_PATH": "/roms/Game.wua"}) {
		t.Fatalf("unsafe shared params: %v", params)
	}
	if shared.UnmarshalJSONField("metadata", &meta) != nil || meta["sha1"] != "ABCD" || meta["crc32"] != "CAFE" || meta["platform"] != "wiiu" {
		t.Fatalf("incomplete shared metadata: %v", meta)
	}
	if shared.UnmarshalJSONField("iconUrls", &icons) != nil || len(icons) != 2 || icons[0].URL != "/us.png" || icons[1].URL != "/eu.png" || icons[0].BackdropURL == nil || *icons[0].BackdropURL != "/back.png" {
		t.Fatalf("incomplete shared artwork: %v", icons)
	}
	preference := func(user *core.Record, id, legacy, last string, hidden bool) *core.Record {
		t.Helper()
		prefs, err := app.FindAllRecords("shortcut_preferences", dbx.HashExp{"user": user.Id, "shortcut": id})
		if err != nil || len(prefs) != 1 {
			t.Fatalf("%s / %s: %d preferences, err=%v", user.Id, id, len(prefs), err)
		}
		rec := prefs[0]
		if rec.GetString("legacyId") != legacy || rec.GetString("lastLaunchedAt") != last || rec.GetBool("hidden") != hidden {
			t.Fatalf("wrong preferences for %s / %s: %v", user.Id, id, rec.PublicExport())
		}
		return rec
	}
	pref := preference(alice, "bobgame", "alicegame", earlier, true)
	preference(bob, "bobgame", "", later, false)
	preference(cara, "bobgame", "caragame", "", false)
	preference(alice, "canonical", "", later, true)
	preference(alice, "steamgame", "", earlier, true)

	for _, rec := range []*core.Record{shared, private, pref} {
		col := rec.Collection()
		for _, user := range []*core.Record{nil, alice, bob} {
			info := &core.RequestInfo{Auth: user}
			want := user == alice || user == bob && rec == shared
			for _, rule := range []*string{col.ListRule, col.ViewRule} {
				if got, err := app.CanAccessRecord(rec, info, rule); err != nil || got != want {
					t.Fatalf("%s: read=%t, want %t, err=%v", col.Name, got, want, err)
				}
			}
		}
		for _, rule := range []*string{col.CreateRule, col.UpdateRule, col.DeleteRule} {
			if ok, err := app.CanAccessRecord(rec, &core.RequestInfo{Auth: alice}, rule); err != nil || ok {
				t.Fatalf("%s: write=%t, err=%v", col.Name, ok, err)
			}
		}
	}
	if err := app.Delete(bob); err != nil {
		t.Fatal(err)
	}
	if n, err := app.CountRecords("shortcut_preferences", dbx.HashExp{"shortcut": shared.Id}); err != nil || n != 2 {
		t.Fatalf("after profile deletion: %d shared preferences, err=%v", n, err)
	}
	if err := app.Delete(shared); err != nil {
		t.Fatal(err)
	}
	if n, err := app.CountRecords("shortcut_preferences"); err != nil || n != 2 {
		t.Fatalf("after shortcut deletion: %d preferences, err=%v", n, err)
	}
}

func TestSharedShortcutMigrationUsesInstalledVolumes(t *testing.T) {
	app := libraryBeforeSharing(t)
	const (
		builtin = catalog.BuiltinSourceURL
		shared  = `{"category":"emulator","volumes":[{"id":"roms","scope":"shared","containerPath":"/roms","hostPath":"/srv/games"}]}`
		perUser = `{"volumes":[{"id":"roms","scope":"perUser","containerPath":"/roms","hostPath":"games"}]}`
	)
	cases := []struct {
		slug, source, pinned, overrides, path string
		share                                 bool
	}{
		{"cemu", builtin, shared, perUser, "/roms/Game.wua", false},
		{"eden", builtin, `null`, perUser, "/roms/Game.nsp", false},
		{"eden-nx2", builtin, shared, `null`, "/roms/Game.nup", true},
		{"azahar", builtin, `{"category":"launcher"}`, shared, "/roms/Game.3ds", false},
		{"xemu", "https://example.org", shared, `null`, "/roms/Game.iso", false},
		{"rpcs3", builtin, shared, `null`, "/roms/../private/Game.iso", false},
		{"pcsx2", builtin, `{"category":"emulator","volumes":[{"id":"roms","scope":"shared","containerPath":"/other"}]}`, `null`, "/roms/ps2/Game.iso", false},
		{"recomplauncher", builtin, `null`, `null`, "/roms/Game.z64", false},
	}
	for _, tc := range cases {
		_, err := app.DB().Insert("apps", dbx.Params{"id": tc.slug, "slug": tc.slug, "catalogSource": tc.source, "catalogSpec": tc.pinned, "spec": tc.overrides}).Execute()
		if err != nil {
			t.Fatal(err)
		}
		_, err = app.DB().Insert("app_shortcuts", dbx.Params{
			"id": tc.slug, "app": tc.slug, "user": "player", "name": "Game", "externalId": "game", "launchParams": `{"SHORTCUT_PATH":"` + tc.path + `"}`,
		}).Execute()
		if err != nil {
			t.Fatal(err)
		}
	}
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	for _, tc := range cases {
		game, err := app.FindRecordById("app_shortcuts", tc.slug)
		if err != nil {
			t.Fatal(err)
		}
		if got := game.GetString("user") == ""; got != tc.share {
			t.Errorf("%s: shared=%t, want %t", tc.slug, got, tc.share)
		}
	}
}
