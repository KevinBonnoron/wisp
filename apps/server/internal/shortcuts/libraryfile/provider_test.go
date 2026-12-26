package libraryfile

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

const sampleLibrary = `{
  "version": 1,
  "shortcuts": [
    {
      "externalId": "snes:Super Mario World.sfc",
      "name": "Super Mario World",
      "launchParams": {
        "RETROARCH_CORE": "snes9x",
        "SHORTCUT_PATH": "/roms/snes/Super Mario World.sfc"
      },
      "metadata": {
        "platform": "snes",
        "crc32": "B19ED489",
        "md5": "CDD3C8C37322978CA8669B34BC89C804",
        "sha1": "6B47BB75D16514B6A476AA0C73A683A2A4C18765"
      }
    },
    {
      "externalId": "megadrive:Sonic.md",
      "name": "Sonic",
      "launchParams": {"RETROARCH_CORE": "genesis_plus_gx", "SHORTCUT_PATH": "/roms/megadrive/Sonic.md"},
      "metadata": {"platform": "megadrive"}
    }
  ]
}`

func writeLibrary(t *testing.T, dir, content string) string {
	t.Helper()
	path := filepath.Join(dir, "library.json")
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}

	return path
}

func TestScan_ParsesShortcuts(t *testing.T) {
	dir := t.TempDir()
	path := writeLibrary(t, dir, sampleLibrary)

	out, err := New().Scan(shortcuts.ScanInput{HostRootDir: path})
	if err != nil {
		t.Fatalf("scan: %v", err)
	}

	if len(out) != 2 {
		t.Fatalf("got %d shortcuts, want 2: %v", len(out), out)
	}

	mario := out[0]
	if mario.Name != "Super Mario World" {
		t.Errorf("name: %q", mario.Name)
	}

	if mario.Metadata["platform"] != "snes" {
		t.Errorf("metadata.platform: %q", mario.Metadata["platform"])
	}

	if mario.Metadata["crc32"] != "B19ED489" {
		t.Errorf("metadata.crc32 lost in parse, got %q", mario.Metadata["crc32"])
	}

	if mario.Hashes.CRC32 != "B19ED489" || mario.Hashes.SHA1 == "" {
		t.Errorf("hashes lost in parse, got %+v", mario.Hashes)
	}

	if mario.LaunchParams["RETROARCH_CORE"] != "snes9x" {
		t.Errorf("core lost in parse, got %q", mario.LaunchParams["RETROARCH_CORE"])
	}
}

func TestScan_LegacyNintendoManifest(t *testing.T) {
	path := writeLibrary(t, t.TempDir(), `{"shortcuts":[
		{"externalId":"legacy","name":"Launcher","launchParams":{"LAUNCHER":"cemu","SHORTCUT_PATH":"/roms/Game.wua"},"metadata":{"crc32":"FEDCBA98"},"iconUrl":"https://media.screenscraper.fr/api2/mediaJeu.php?devpassword=synthetic"},
		{"externalId":"wiiu:Game.wud","name":"Prefix","metadata":null,"iconUrl":"/api/covers/old"},
		{"externalId":"00050000aabbccdd","name":"Title ID","metadata":{"platform":""},"iconUrl":"/custom.png"},
		{"externalId":"other","name":"Path","launchParams":{"SHORTCUT_PATH":"/roms/Game.WUX"}},
		{"externalId":"0400000012340000","name":"New generation"},
		{"externalId":"0100000012340000","name":"Original","launchParams":{"LAUNCHER":"eden-nx2","SHORTCUT_PATH":"/roms/Original.nsp"}},
		{"externalId":"snes:Game.sfc","name":"Existing","metadata":{"platform":"snes"},"iconUrl":"https://MEDIA.SCREENSCRAPER.FR/game.png"},
		{"externalId":"snes:Other.sfc","name":"Existing","metadata":{"platform":"snes"},"iconUrl":"https://example.org/game.jpg?devpassword=synthetic"},
		{"externalId":"snes:Local.sfc","name":"Local","metadata":{"platform":"snes"},"iconUrl":"/api/covers/local"},
		{"externalId":"00050000aaaaaaaa","name":"Another launcher","launchParams":{"LAUNCHER":"retroarch"}}
	]}`)
	p := New()
	games, err := p.Scan(shortcuts.ScanInput{HostRootDir: path})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"wiiu", "wiiu", "wiiu", "wiiu", "switch2", "switch", "snes", "snes", "snes", ""}
	if len(games) != len(want) {
		t.Fatalf("got %d entries, want %d", len(games), len(want))
	}
	for i, platform := range want {
		g := games[i]
		if g.Metadata["platform"] != platform {
			t.Errorf("entry %d: platform %q, want %q", i, g.Metadata["platform"], platform)
		}
		switch i {
		case 2:
			if len(g.IconURLs) != 1 || g.IconURLs[0].URL != "/custom.png" {
				t.Error("custom icon lost")
			}
		case 8:
			if len(g.IconURLs) != 1 || g.IconURLs[0].URL != "/api/covers/local" {
				t.Error("unrelated local cover lost")
			}
		default:
			if len(g.IconURLs) != 0 {
				t.Errorf("entry %d: stale icon imported", i)
			}
		}
	}

	if games[0].Hashes.CRC32 != "FEDCBA98" {
		t.Error("lost manifest checksum")
	}
}

func TestSharedManifestCannotExportProfileSettings(t *testing.T) {
	dir := t.TempDir()
	input := shortcuts.ScanInput{Config: shortcuts.ProviderConfig{SharedLauncher: "retroarch"}}
	for _, params := range []string{
		`{"SHORTCUT_PATH":"/roms/../config/secret","RETROARCH_CORE":"nestopia"}`,
		`{"SHORTCUT_PATH":"/roms/nes/Game.nes","RETROARCH_CORE":"../private"}`,
	} {
		input.HostRootDir = writeLibrary(t, dir, `{"shortcuts":[{"name":"Game","externalId":"nes:Game.nes","launchParams":`+params+`}]}`)
		if _, err := New().Scan(input); err == nil {
			t.Fatalf("accepted unsafe launch: %s", params)
		}
	}
	input.HostRootDir = writeLibrary(t, dir, `{"shortcuts":[{"name":"Game","externalId":"nes:Game.nes","launchParams":{"LAUNCHER":"other","SHORTCUT_PATH":"/roms/nes/Game.nes","RETROARCH_CORE":"nestopia","EXTRA":"private"},"iconUrl":"https://example.org/private"}]}`)
	games, err := New().Scan(input)
	if err != nil || len(games) != 1 {
		t.Fatalf("missing shared game: %v, %v", games, err)
	}
	params := games[0].LaunchParams
	if params["LAUNCHER"] != "retroarch" || params["RETROARCH_CORE"] != "nestopia" || params["EXTRA"] != "" || len(games[0].IconURLs) != 0 {
		t.Fatalf("shared profile data: %+v", games[0])
	}
}

func TestScan_MissingFileIsNotAnError(t *testing.T) {
	out, err := New().Scan(shortcuts.ScanInput{HostRootDir: "/non/existent/library.json"})
	if err != nil {
		t.Fatalf("missing file should not error, got %v", err)
	}

	if out != nil {
		t.Errorf("expected nil, got %v", out)
	}
}

func TestScan_InvalidJSONReturnsError(t *testing.T) {
	dir := t.TempDir()
	path := writeLibrary(t, dir, "{not json")

	_, err := New().Scan(shortcuts.ScanInput{HostRootDir: path})
	if err == nil {
		t.Fatal("expected error for invalid JSON")
	}
}

func TestScan_SkipsMalformedEntries(t *testing.T) {
	dir := t.TempDir()
	path := writeLibrary(t, dir, `{
        "version": 1,
        "shortcuts": [
            {"externalId": "good", "name": "Good"},
            {"externalId": "", "name": "missing id"},
            {"externalId": "x", "name": ""}
        ]
    }`)

	out, err := New().Scan(shortcuts.ScanInput{HostRootDir: path})
	if err != nil {
		t.Fatalf("scan: %v", err)
	}

	if len(out) != 1 || out[0].Name != "Good" {
		t.Errorf("expected only the well-formed entry, got %v", out)
	}
}

func TestScan_EmptyPathErrors(t *testing.T) {
	_, err := New().Scan(shortcuts.ScanInput{HostRootDir: ""})
	if err == nil {
		t.Fatal("expected error when containerPath unset")
	}
}

func TestWatchPaths_ReturnsParentDir(t *testing.T) {
	p := New()
	paths := p.WatchPaths("/foo/bar/library.json", shortcuts.ProviderConfig{})
	if len(paths) != 1 || paths[0] != "/foo/bar" {
		t.Errorf("expected [/foo/bar], got %v", paths)
	}
}

func TestHotLaunchIsNil(t *testing.T) {
	if cmd := New().HotLaunchCommand(map[string]string{"X": "Y"}); cmd != nil {
		t.Errorf("expected nil hot-launch, got %v", cmd)
	}
}
