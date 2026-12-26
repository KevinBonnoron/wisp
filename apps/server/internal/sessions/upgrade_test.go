package sessions

import (
	"errors"
	"log/slog"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/config"
)

func TestConfigurationUpgrade(t *testing.T) {
	pb := newCatalogTestDB(t)
	dir := t.TempDir()
	m := &Manager{pb: pb, cfg: config.Config{DataRoot: dir}, logger: slog.Default(), catalog: catalog.NewManager(pb, nil, dir)}
	create := func(col string, fields map[string]any) *core.Record {
		t.Helper()
		collection, err := pb.FindCollectionByNameOrId(col)
		if err != nil {
			t.Fatal(err)
		}
		r := core.NewRecord(collection)
		for k, v := range fields {
			r.Set(k, v)
		}
		if err := pb.Save(r); err != nil {
			t.Fatal(err)
		}
		return r
	}
	install := func(slug string, volumes []catalog.Volume, overrides string) *core.Record {
		t.Helper()
		entry, err := m.catalog.Find(t.Context(), catalog.BuiltinSourceURL, slug)
		if err != nil || entry == nil {
			t.Fatalf("load %s: %v", slug, err)
		}
		old := entry.Spec
		old.Version = "0.0.1-alpha"
		if volumes != nil {
			old.Volumes = volumes
		}
		saved := create("apps", map[string]any{"slug": slug, "catalogSource": catalog.BuiltinSourceURL, "version": old.Version, "catalogSpec": old, "spec": overrides})
		app, err := m.LoadApp(saved.Id)
		if err != nil {
			t.Fatal(err)
		}
		return app
	}
	player := create("users", map[string]any{"role": "player", "email": "player@example.com", "password": "test-passphrase"})
	app := install("eden", nil, `{"volumes":[{"id":"roms","scope":"shared","hostPath":"/mnt/nas","containerPath":"/roms","mode":"ro"}],"container":{"env":{"KEEP":"yes"}},"features":{"mods":null}}`)
	plan, err := m.Upgrade(t.Context(), app.Id, nil)
	if err != nil || plan.From != app.GetString("version") || !catalog.Newer(plan.To, plan.From) {
		t.Fatalf("upgrade preview: %+v %v", plan, err)
	}
	assertConflict := func(r UpgradePlan) {
		t.Helper()
		if _, err := m.Upgrade(t.Context(), app.Id, &r); !errors.Is(err, ErrUpgradeConflict) {
			t.Fatalf("expected upgrade conflict, got %v", err)
		}
	}
	assertConflict(UpgradePlan{From: "0.0.0", To: plan.To})
	assertConflict(UpgradePlan{From: plan.From, To: "3.0.0"})
	active := create("sessions", map[string]any{"app": app.Id, "user": player.Id, "status": "starting"})
	for _, status := range []string{"starting", "ready", "stopping"} {
		active.Set("status", status)
		if err := pb.Save(active); err != nil {
			t.Fatal(err)
		}
		assertConflict(plan)
	}
	active.Set("status", "stopped")
	if err := pb.Save(active); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Upgrade(t.Context(), app.Id, &plan); err != nil {
		t.Fatal(err)
	}
	assertConflict(plan)
	m.setImageStatus(app, ImageStatusUpToDate, "digest")
	upgraded, err := m.LoadApp(app.Id)
	if err != nil {
		t.Fatal(err)
	}
	if upgraded.GetString("version") != plan.To || upgraded.GetString("spec") != app.GetString("spec") {
		t.Fatalf("version or settings lost: got %s %s, want %s %s", upgraded.GetString("version"), upgraded.GetString("spec"), plan.To, app.GetString("spec"))
	}
	spec, err := m.readSpec(upgraded)
	if err != nil || spec.Version != plan.To || spec.Container.Env["KEEP"] != "yes" || spec.Features["mods"] != nil || spec.Translations["fr"].Volumes["shared-keys"] == "" {
		t.Fatalf("overrides or translations lost: %v", err)
	}

	az := install("azahar", []catalog.Volume{
		{ID: "config", Scope: "perUser", HostPath: "previous-saves", ContainerPath: "/config", Mode: "rw"},
		{ID: "roms", Scope: "shared", HostPath: "/data/shared/roms", ContainerPath: "/old-roms", Mode: "rw"},
	}, `{"volumes":[{"id":"roms","scope":"shared","hostPath":"/nas/3ds","containerPath":"/old-roms","mode":"rw"}]}`)
	upgrade := func(app *core.Record) *core.Record {
		t.Helper()
		plan, err := m.Upgrade(t.Context(), app.Id, nil)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := m.Upgrade(t.Context(), app.Id, &plan); err != nil {
			t.Fatal(err)
		}
		fresh, err := m.LoadApp(app.Id)
		if err != nil {
			t.Fatal(err)
		}
		return fresh
	}
	pinned, err := m.readSpec(az)
	if err != nil || pinned.Volumes[1].ContainerPath != "/old-roms" {
		t.Fatalf("new catalog leaked into pinned installation: %v", err)
	}
	updated, err := m.readSpec(upgrade(az))
	if err != nil {
		t.Fatal(err)
	}
	_, roms, _, err := findMount(updated, "/roms")
	if err != nil || roms.HostPath != "/nas/3ds" || roms.Mode != "ro" {
		t.Fatalf("ROM mount not rebased: %+v %v", roms, err)
	}
	_, saves, _, err := findMount(updated, "/config")
	if err != nil || saves.HostPath != "previous-saves" {
		t.Fatalf("saves moved: %+v %v", saves, err)
	}
	steam := install("steam", nil, `{"volumes":[{"id":"library","scope":"shared","hostPath":"/games","containerPath":"/config/.local/share/Steam/steamapps","mounts":[{"name":"common","mode":"rw","hostPath":"/nas/common"}]}],"custom":"preserved"}`)
	steam = upgrade(steam)
	if !strings.Contains(steam.GetString("spec"), "preserved") {
		t.Fatal("lost extra settings")
	}
	spec, err = m.readSpec(steam)
	if err != nil {
		t.Fatal(err)
	}
	_, mount, _, err := findMount(spec, "/config/.local/share/Steam/steamapps/common")
	if err != nil || mount.HostPath != "/nas/common" {
		t.Fatalf("lost custom directory: %+v %v", mount, err)
	}
}
