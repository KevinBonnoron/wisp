package sessions

import (
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/config"
)

func TestEdenFileOverlay(t *testing.T) {
	t.Setenv("PUID", strconv.Itoa(os.Getuid()))
	t.Setenv("PGID", strconv.Itoa(os.Getgid()))
	pb := newCatalogTestDB(t)
	for _, slug := range []string{"eden", "eden-nx2"} {
		t.Run(slug, func(t *testing.T) {
			data, nas := t.TempDir(), t.TempDir()
			m := &Manager{cfg: config.Config{DataRoot: data, BrowseRoots: []string{nas}}, hostDataRoot: "/host/wisp"}
			entry, err := catalog.NewManager(pb, nil, data).Find(t.Context(), catalog.BuiltinSourceURL, slug)
			if err != nil || entry == nil {
				t.Fatalf("load %s: %v", slug, err)
			}
			base := entry.Spec
			user := core.NewRecord(core.NewAuthCollection("users"))
			user.Id = "one"
			user.Set("role", "player")
			relative := ".local/share/" + slug + "/keys/prod.keys"
			private := filepath.Join(data, "users", user.Id, slug, relative)
			if err := os.MkdirAll(filepath.Dir(private), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(private, []byte("personal"), 0o600); err != nil {
				t.Fatal(err)
			}
			const empty = "/host/wisp/.wisp-empty-file"
			check := func(spec *catalog.Spec, source, title string) {
				t.Helper()
				binds, err := m.buildBinds(spec, user)
				if err != nil {
					t.Fatal(err)
				}
				if source == empty || title == empty {
					info, err := os.Lstat(filepath.Join(data, ".wisp-empty-file"))
					if err != nil || !info.Mode().IsRegular() || info.Size() != 0 {
						t.Fatalf("missing empty mask: %v, %v", info, err)
					}
				}
				want := []string{
					"/host/wisp/users/" + user.Id + "/" + slug + ":/config:rw",
					"/host/wisp/shared/roms:/roms:ro",
					source + ":/config/" + relative + ":ro",
					title + ":/config/" + filepath.Dir(relative) + "/title.keys:ro",
				}
				slices.Sort(want)
				slices.Sort(binds)
				if !slices.Equal(binds, want) {
					t.Fatalf("binds %v, want %v", binds, want)
				}
				files, err := m.resolveAppFiles(&base, spec, user)
				if err != nil {
					t.Fatal(err)
				}
				if len(files) != 0 {
					t.Fatalf("wrong player slots: %+v", files)
				}
			}
			check(&base, empty, empty)
			user.Set("role", "admin")
			files, err := m.resolveAppFiles(&base, &base, user)
			if err != nil {
				t.Fatal(err)
			}
			idx := slices.IndexFunc(files, func(f AppFile) bool { return f.ID == "shared-prod-keys" })
			if len(files) != 2 || idx < 0 || !files[idx].Shared || !files[idx].SingleFile || files[idx].External ||
				files[1-idx].ID != "shared-title-keys" || !files[1-idx].Shared || !files[1-idx].SingleFile || files[1-idx].External {
				t.Fatalf("missing admin upload: %+v", files)
			}
			shared := files[idx]
			dir, err := shared.OpenFolder(data, nil, true)
			if err != nil {
				t.Fatal(err)
			}
			defer dir.Close()
			if err := dir.WriteFile(shared.Path, []byte("machine"), 0o600); err != nil {
				t.Fatal(err)
			}
			user.Set("role", "player")
			check(&base, "/host/wisp/shared/keys/switch/prod.keys", empty)
			if err := dir.WriteFile("title.keys", []byte("titles"), 0o600); err != nil {
				t.Fatal(err)
			}
			if saved, err := os.ReadFile(private); err != nil || string(saved) != "personal" {
				t.Fatalf("private file replaced: %v", err)
			}
			user.Id = "two"
			check(&base, "/host/wisp/shared/keys/switch/prod.keys", "/host/wisp/shared/keys/switch/title.keys")
			if err := dir.Remove(shared.Path); err != nil {
				t.Fatal(err)
			}
			check(&base, empty, "/host/wisp/shared/keys/switch/title.keys")
			v := base.Volumes[slices.IndexFunc(base.Volumes, func(v catalog.Volume) bool { return v.ID == shared.Volume })]
			v.HostPath = nas
			spec := catalog.Merge(base, &catalog.Overrides{Volumes: []catalog.Volume{v}})
			title := filepath.Join(nas, "title.keys")
			if err := os.WriteFile(title, []byte("titles"), 0o600); err != nil {
				t.Fatal(err)
			}
			check(&spec, empty, title)
			path := filepath.Join(nas, "prod.keys")
			if err := os.Symlink(private, path); err != nil {
				t.Fatal(err)
			}
			check(&spec, empty, title)
			if err := os.Remove(path); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte("NAS"), 0o600); err != nil {
				t.Fatal(err)
			}
			check(&spec, path, title)
			m.cfg.BrowseRoots = nil
			check(&spec, empty, empty)
			m.cfg.BrowseRoots = []string{data}
			v.HostPath = filepath.Dir(private)
			spec = catalog.Merge(base, &catalog.Overrides{Volumes: []catalog.Volume{v}})
			check(&spec, empty, empty)
			if saved, err := os.ReadFile(private); err != nil || string(saved) != "personal" {
				t.Fatalf("private file modified by mask: %v", err)
			}
			mask := filepath.Join(data, ".wisp-empty-file")
			if err := os.Remove(mask); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(private, mask); err != nil {
				t.Fatal(err)
			}
			if _, err := m.buildBinds(&base, user); err == nil {
				t.Fatal("bound a symlink as the mask")
			}
		})
	}
}
