package catalog

import (
	"encoding/json"
	"strings"
	"testing"
	"testing/fstest"
)

func TestNestedCatalogApp(t *testing.T) {
	src := origin{files: "https://example.org", read: fsReader(fstest.MapFS{
		"manifest.json": {Data: []byte(`{"schemaVersion":1,"name":"Example","defaultLocale":"es","apps":["tools/demo"]}`)},
		"tools/demo/app.json": {Data: []byte(`{
			"schemaVersion":1,"name":"Demo","version":"0.0.1","category":"my-tools","container":{"image":"demo"},
			"volumes":{
				"profile":{"scope":"perUser","containerPath":"/config"},
				"assets":{"scope":"shared","hostPath":"games/data","containerPath":"/assets",
					"files":{"setup":{"path":"setup.bin","maxBytes":4096}}}
			},
			"features":{"shortcuts":{"provider":"library-file"}}
		}`)},
		"tools/demo/i18n/es.json": {Data: []byte(`{"description":"Herramientas","volumes":{"profile":"Perfil"}}`)},
	})}
	entries, err := NewManager(nil, nil, "/srv/wisp").fetchSource(t.Context(), src)
	if err != nil || len(entries) != 1 {
		t.Fatalf("load catalog: %+v, %v", entries, err)
	}
	spec := entries[0].Spec
	if entries[0].IconURL != "https://example.org/tools/demo/icon.svg" || spec.Slug != "demo" || spec.Translations[spec.DefaultLocale].Volumes["profile"] != "Perfil" {
		t.Fatalf("wrong app identity or locale: %+v", entries[0])
	}
	if len(spec.Volumes) != 2 || spec.Volumes[0].HostPath != "demo" || spec.Volumes[0].Mode != "rw" || spec.Volumes[1].HostPath != "/srv/wisp/shared/games/data" || spec.Volumes[1].Mode != "ro" {
		t.Fatalf("wrong mount order or permissions: %+v", spec.Volumes)
	}
	if len(spec.Files) != 1 || spec.Files[0].ID != "setup" || spec.Files[0].Volume != "assets" || spec.Files[0].Path != "setup.bin" {
		t.Fatalf("wrong file destination: %+v", spec.Files)
	}
	var shortcuts FeatureShortcuts
	if err := json.Unmarshal(spec.Features["shortcuts"], &shortcuts); err != nil || shortcuts.ContainerPath != "/config/.local/share/wisp/library.json" {
		t.Fatalf("unresolved library path: %+v, %v", shortcuts, err)
	}
}

func TestRejectInvalidManifestVolumes(t *testing.T) {
	for name, volumes := range map[string]string{
		"array":             `[]`,
		"absolute path":     `{"assets":{"scope":"shared","hostPath":"/etc","containerPath":"/assets"}}`,
		"parent path":       `{"assets":{"scope":"shared","hostPath":"../users","containerPath":"/assets"}}`,
		"profile collision": `{"one":{"scope":"perUser","containerPath":"/one"},"two":{"scope":"perUser","containerPath":"/two"}}`,
		"duplicate ID":      `{"one":{"scope":"perUser","containerPath":"/one"},"one":{"scope":"shared","hostPath":"two","containerPath":"/two"}}`,
		"mount escape":      `{"assets":{"scope":"shared","hostPath":"assets","containerPath":"/assets","mounts":[{"name":"..","mode":"rw"}]}}`,
		"host override":     `{"assets":{"scope":"shared","hostPath":"assets","containerPath":"/assets","mounts":[{"name":"one","mode":"ro","hostPath":"/etc"}]}}`,
	} {
		t.Run(name, func(t *testing.T) {
			var app appManifest
			raw := `{"schemaVersion":1,"name":"Demo","version":"0.0.1","container":{"image":"demo"},"volumes":` + volumes + `}`
			if err := decodeJSON(strings.NewReader(raw), &app); err == nil {
				if _, err := app.normalize("demo", "en", "/data"); err == nil {
					t.Fatalf("accepted %s", volumes)
				}
			}
		})
	}
}
