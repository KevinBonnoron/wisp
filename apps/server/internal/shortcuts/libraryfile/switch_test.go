package libraryfile

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/KevinBonnoron/wisp/internal/nintendo"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func switchCatalog(t *testing.T) *nintendo.Catalog {
	t.Helper()
	dir := t.TempDir()
	for file, data := range map[string]string{
		"switch.txt":    "TITLES = https://www.gametdb.com\nAKUTB = Hyrule Warriors: Definitive Edition\nBAS6A = Xenoblade Chronicles X: Definitive Edition\n",
		"switch-fr.txt": "TITLES = https://www.gametdb.com\nAKUTB = Hyrule Warriors: Definitive Edition\n",
		"cards.xml":     `<releases><release><serial>LA-H-AKUTB</serial><titleid>0100AE00096EA000</titleid></release><release><serial>LA-H-BAS6A</serial><titleid>0100453019AA8000</titleid></release></releases>`,
		"eshop.json": `{"response":{"docs":[
			{"title":"The Legend of Zelda: Breath of the Wild","originally_for_t":"HAC","application_id_s":"01007ef00011e000"},
			{"title":"Mario Tennis Aces","originally_for_t":"HAC","application_id_s":"0100bde00862a000"},
			{"title":"Xenoblade Chronicles 2 – Nintendo Switch 2 Edition","originally_for_t":"BEE","application_id_s":"0100e95004038000"}
		]}}`,
	} {
		if err := os.WriteFile(filepath.Join(dir, file), []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	titles := nintendo.NewCatalog(dir)
	if err := titles.Refresh(t.Context(), "switch"); err != nil {
		t.Fatal(err)
	}
	return titles
}

func TestEdenWithoutPlatform(t *testing.T) {
	const raw = `{"shortcuts":[
		{"externalId":"switch:Mario Tennis Aces [UPD2].nsp","name":"Mario Tennis Aces [UPD2]"},
		{"externalId":"switch:Mario Tennis Aces [0100bde00862a000][v0].nsp","name":"Mario Tennis Aces [0100bde00862a000][v0]","metadata":{"crc32":"FEDCBA98"}},
		{"externalId":"switch:Mario Tennis Aces [UPD][0100bde00862a800][v196608].nsp","name":"Mario Tennis Aces [UPD][0100bde00862a800][v196608]"},
		{"externalId":"0100ae00096ea000","name":"HW","launchParams":{"LAUNCHER":"eden-nx2","SHORTCUT_PATH":"/roms/HW.nsp"}},
		{"externalId":"switch:Legend of Zelda, The - Breath of the Wild.xci","name":"Legend of Zelda, The - Breath of the Wild"},
		{"externalId":"3ds:Other","name":"Other [DLC]","metadata":{"platform":"3ds"}}
	]}`
	provider := New()
	titles := switchCatalog(t)
	file := writeLibrary(t, t.TempDir(), raw)
	games, err := provider.Scan(shortcuts.ScanInput{HostRootDir: file, Titles: titles})
	if err != nil {
		t.Fatal(err)
	}
	if len(games) != 4 || games[0].Name != "Mario Tennis Aces" || games[0].ExternalID != "0100BDE00862A000" ||
		games[0].Metadata["platform"] != "switch" || games[0].Hashes.CRC32 != "FEDCBA98" ||
		games[1].Name != "Hyrule Warriors: Definitive Edition" || games[2].Name != "The Legend of Zelda: Breath of the Wild" || games[3].Name != "Other [DLC]" {
		t.Fatalf("unexpected games: %+v", games)
	}
	if games[1].ExternalID != "0100AE00096EA000" {
		t.Fatalf("lost the manifest's title ID: %+v", games[1])
	}
}

func TestNX2ProgramLibrary(t *testing.T) {
	const raw = `{"shortcuts":[
		{"externalId":"0400486024DEC000","name":"The Legend of Zelda Ocarina of Time [0400486024DEC000][v131072]","launchParams":{"SHORTCUT_PATH":"/roms/Zelda.nup"},"metadata":{"platform":"switch"}},
		{"externalId":"0400E95004038001","name":"Xenoblade Chronicles 2 [0400E95004038001] [3.0.1]","launchParams":{"SHORTCUT_PATH":"/roms/Xenoblade Chronicles 2 [0400E95004038001] [3.0.1].nup"},"metadata":{"platform":"switch"}},
		{"externalId":"0400E95004038801","name":"Xenoblade Chronicles 2 [0400E95004038801] [3.0.2]","launchParams":{"SHORTCUT_PATH":"/roms/Patch.nup"}},
		{"externalId":"0400E95004039001","name":"Expansion","launchParams":{"SHORTCUT_PATH":"/roms/Expansion.nup"}},
		{"externalId":"0400E95004038002","name":"Other [UPD]","launchParams":{"SHORTCUT_PATH":"/roms/Update.nup"}},
		{"externalId":"0400E95004038003","name":"Other","launchParams":{"SHORTCUT_PATH":"/roms/Other.nsp"}},
		{"externalId":"0100E95004038000","name":"Xenoblade Chronicles 2","launchParams":{"SHORTCUT_PATH":"/roms/Xenoblade Chronicles 2.xci"}},
		{"externalId":"0100E95004038800","name":"Xenoblade Chronicles 2 [v1114112]","launchParams":{"SHORTCUT_PATH":"/roms/Patch.nsp"}},
		{"externalId":"0100E95004039001","name":"Expansion","launchParams":{"SHORTCUT_PATH":"/roms/Expansion.nsp"}}
	]}`
	input := shortcuts.ScanInput{HostRootDir: writeLibrary(t, t.TempDir(), raw), Config: shortcuts.ProviderConfig{SharedLauncher: "eden-nx2"}}
	for _, titles := range []*nintendo.Catalog{nil, switchCatalog(t)} {
		input.Titles = titles
		games, err := New().Scan(input)
		if err != nil {
			t.Fatal(err)
		}
		if len(games) != 3 || games[0].ExternalID != "0400486024DEC000" {
			t.Fatalf("unexpected NX2 games: %+v", games)
		}
		original := games[2]
		if original.ExternalID != "0100E95004038000" || original.Name != "Xenoblade Chronicles 2" || original.Metadata["platform"] != "switch" ||
			original.LaunchParams["SHORTCUT_PATH"] != "/roms/Xenoblade Chronicles 2.xci" {
			t.Fatalf("lost the original Switch release: %+v", original)
		}
		game := games[1]
		want := "Xenoblade Chronicles 2"
		if titles != nil {
			want += " – Nintendo Switch 2 Edition"
		}
		if game.ExternalID != "0400E95004038001" || game.Name != want || game.Metadata["platform"] != "switch2" ||
			game.LaunchParams["SHORTCUT_PATH"] != "/roms/Xenoblade Chronicles 2 [0400E95004038001] [3.0.1].nup" {
			t.Fatalf("wrong NX2 program: %+v", game)
		}
	}
}

func TestSwitchLibrary(t *testing.T) {
	titles := switchCatalog(t)
	for _, reverse := range []bool{false, true} {
		var lib library
		for _, file := range []string{
			"Tennis [0100bde00862a000][v0].nsp", "Tennis [UPD2].nsp", "Tennis [UPD][0100bde00862a800][v196608].nsp",
			"Adventure v1.0.0.nsp", "Adventure - Update 1.2.0.nsp", "Adventure Update v1.4.3.nsp",
			"Series X.xci", "Series X [v2.9.0 + DLC].nsp", "Series X [v2.10.0 + DLC].nsp",
			"Series X [DLC Pack] [0100453019AA9001].nsp", "Series X[0100453019AA8800][2.0.0][196608][21.2.0].nsp",
			"Series 2.xci", "Series 2 - Torna.xci", "Other [DLC].nsp", "Patch [0100AE00096EA800].nsp",
			"Edition [0100000012340000].nsp", "Edition [0100000012342000].nsp",
			"Legend of Zelda, The - Breath of the Wild.xci",
			"Adventure [0400000012340000].nup", "Adventure [0400000012340800].nup",
			"Island.nup", "Island [0400000012340802].nup", "Island [0400000012341002].nup",
			"Other Game.NUP", "Other Game.nsp",
		} {
			lib.Shortcuts = append(lib.Shortcuts, item{ExternalID: "switch:" + file, Name: file[:len(file)-4],
				LaunchParams: map[string]string{"SHORTCUT_PATH": "/roms/" + file}, Metadata: map[string]string{"platform": "switch"}})
		}
		lib.Shortcuts = append(lib.Shortcuts, item{ExternalID: "3ds:Other", Name: "Other [DLC]", Metadata: map[string]string{"platform": "3ds"}})
		if reverse {
			slices.Reverse(lib.Shortcuts)
		}
		data, err := json.Marshal(lib)
		if err != nil {
			t.Fatal(err)
		}
		games, err := New().Scan(shortcuts.ScanInput{HostRootDir: writeLibrary(t, t.TempDir(), string(data)), Titles: titles})
		if err != nil {
			t.Fatal(err)
		}
		want := map[string]string{
			"0100BDE00862A000": "Mario Tennis Aces", "switch:Adventure v1.0.0.nsp": "Adventure",
			"0100453019AA8000": "Xenoblade Chronicles X: Definitive Edition", "switch:Series 2.xci": "Series 2", "switch:Series 2 - Torna.xci": "Series 2 - Torna",
			"0100000012340000": "Edition", "0100000012342000": "Edition", "3ds:Other": "Other [DLC]",
			"01007EF00011E000": "The Legend of Zelda: Breath of the Wild",
			"0400000012340000": "Adventure", "switch:Other Game.NUP": "Other Game", "switch:Other Game.nsp": "Other Game",
			"0400000012340002": "Island",
		}
		for _, g := range games {
			if g.Name != want[g.ExternalID] {
				t.Errorf("unexpected entry %s %q", g.ExternalID, g.Name)
			}
			if g.ExternalID == "0100453019AA8000" && (!strings.HasSuffix(g.LaunchParams["SHORTCUT_PATH"], "[v2.10.0 + DLC].nsp") || !slices.Contains(g.PreviousIDs, "switch:Series X.xci")) {
				t.Errorf("wrong bundle or lost original: %+v", g)
			}
			if strings.HasSuffix(strings.ToLower(g.LaunchParams["SHORTCUT_PATH"]), ".nup") != (g.Metadata["platform"] == "switch2") {
				t.Errorf("wrong artwork platform for %q: %v", g.ExternalID, g.Metadata)
			}
			delete(want, g.ExternalID)
		}
		if len(want) > 0 {
			t.Errorf("missing: %v", want)
		}
	}
}
