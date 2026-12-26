package catalog

import (
	"io/fs"
	"log/slog"
	"path"
	"strings"
	"testing"

	official "github.com/KevinBonnoron/wisp/catalog"
)

func TestSingleFileConstraints(t *testing.T) {
	for name, change := range map[string]func(*Spec){
		"writable source":  func(s *Spec) { s.Volumes[0].Mode = "rw" },
		"personal source":  func(s *Spec) { s.Volumes[0].Scope = "perUser" },
		"shared target":    func(s *Spec) { s.Volumes[1].Scope = "shared" },
		"outside profile":  func(s *Spec) { s.Volumes[0].ContainerPath = "/config2" },
		"at profile root":  func(s *Spec) { s.Volumes[1].ContainerPath = "/config/keys/machine.bin" },
		"escape directory": func(s *Spec) { s.Files[0].Path = "../machine.bin" },
		"shared volume reused": func(s *Spec) {
			s.Files = append(s.Files, AppFile{ID: "other", Volume: "shared", Path: "other.bin", MaxBytes: 16})
		},
		"personal slot at same target": func(s *Spec) {
			s.Files = append(s.Files, AppFile{ID: "personal", Volume: "config", Path: "keys/machine.bin", MaxBytes: 16})
		},
		"conflicting mount": func(s *Spec) {
			s.Volumes = append(s.Volumes, Volume{ID: "other", Scope: "shared", Mode: "ro", HostPath: "/media", ContainerPath: "/config/keys"})
		},
	} {
		t.Run(name, func(t *testing.T) {
			s := Spec{
				SchemaVersion: schemaVersion, Slug: "demo", Name: "Demo", Icon: "demo.svg", Version: "1.0.0",
				Container: Container{Image: "demo"},
				Volumes: []Volume{
					{ID: "shared", Scope: "shared", Mode: "ro", HostPath: "/data/shared/demo", ContainerPath: "/config/keys"},
					{ID: "config", Scope: "perUser", Mode: "rw", HostPath: "demo", ContainerPath: "/config"},
				},
				Files: []AppFile{{ID: "machine", Volume: "shared", Path: "machine.bin", SingleFile: true, MaxBytes: 16}},
			}
			if err := validateSpec(&s, s.Slug); err != nil {
				t.Fatal(err)
			}
			change(&s)
			if err := validateSpec(&s, s.Slug); err == nil {
				t.Fatal("accepted invalid single-file mount")
			}
		})
	}
}

func TestOfficialCatalogIsComplete(t *testing.T) {
	m := NewManager(nil, slog.New(slog.NewTextHandler(t.Output(), nil)), t.TempDir())
	entries, err := m.fetchSource(t.Context(), m.origin(Source{ID: BuiltinSourceID}))
	if err != nil {
		t.Fatal(err)
	}

	loaded := map[string]bool{}
	for _, entry := range entries {
		loaded[entry.Slug] = true

		if _, err := fs.Stat(official.FS, strings.TrimPrefix(entry.IconURL, OfficialFilesPath+"/")); err != nil {
			t.Errorf("%s: icon: %v", entry.Slug, err)
		}

		for _, locale := range supportedLocales {
			bundle := entry.Spec.Translations[locale]
			if bundle.Description == "" {
				t.Errorf("%s: missing %s description", entry.Slug, locale)
			}
			for _, v := range entry.Spec.Volumes {
				if bundle.Volumes[v.ID] == "" {
					t.Errorf("%s: missing %s label for %q", entry.Slug, locale, v.ID)
				}
			}
		}
	}

	specs, err := fs.Glob(official.FS, "*/app.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, spec := range specs {
		if slug := path.Dir(spec); !loaded[slug] {
			t.Errorf("%s: missing from manifest.json or invalid", slug)
		}
	}
}
