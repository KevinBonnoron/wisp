package shortcuts

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
	_ "github.com/pocketbase/pocketbase/migrations"
)

func TestShortcutPreferences(t *testing.T) {
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ClearBootstrap() })
	save := func(model core.Model) {
		t.Helper()
		if err := app.Save(model); err != nil {
			t.Fatal(err)
		}
	}
	games := core.NewBaseCollection(collectionShortcuts)
	save(games)
	prefs := core.NewBaseCollection(collectionPreferences)
	prefs.Fields.Add(
		&core.TextField{Name: "user"},
		&core.RelationField{Name: "shortcut", CollectionId: games.Id, MaxSelect: 1, CascadeDelete: true},
		&core.BoolField{Name: "hidden"},
		&core.DateField{Name: "lastLaunchedAt"},
		&core.TextField{Name: "legacyId"},
	)
	prefs.AddIndex("idx_user_shortcut", true, "user, shortcut", "")
	save(prefs)
	old, game := core.NewRecord(games), core.NewRecord(games)
	save(old)
	save(game)
	m := NewManager(app, nil, nil, nil)
	get := func(game *core.Record, user string) *core.Record {
		t.Helper()
		pref, err := findPreference(app, game.Id, user)
		if err != nil || pref == nil {
			t.Fatalf("missing preference for %s: %v", user, err)
		}
		return pref
	}

	errs := make(chan error, 2)
	go func() { errs <- m.SetHidden(old, "one", true) }()
	go func() { errs <- m.MarkLaunched(old, "one") }()
	for range 2 {
		if err := <-errs; err != nil {
			t.Error(err)
		}
	}
	first := get(old, "one")
	launched := first.GetDateTime("lastLaunchedAt")
	if !first.GetBool("hidden") || launched.IsZero() {
		t.Fatal("concurrent launch and hide lost a change")
	}
	first.Set("legacyId", "original")
	save(first)
	if err := m.SetHidden(game, "one", false); err != nil {
		t.Fatal(err)
	}
	if err := m.SetHidden(old, "two", true); err != nil {
		t.Fatal(err)
	}
	if err := app.RunInTransaction(func(tx core.App) error {
		if err := mergePreferences(tx, old.Id, game.Id); err != nil {
			return err
		}
		return tx.Delete(old)
	}); err != nil {
		t.Fatal(err)
	}
	one, two := get(game, "one"), get(game, "two")
	if !one.GetBool("hidden") || !one.GetDateTime("lastLaunchedAt").Equal(launched) || one.GetString("legacyId") != "original" {
		t.Fatalf("lost merged preferences: %v", one.PublicExport())
	}
	if !two.GetBool("hidden") || !two.GetDateTime("lastLaunchedAt").IsZero() || two.GetString("legacyId") != old.Id {
		t.Fatalf("incorrect reparented preferences: %v", two.PublicExport())
	}
}
