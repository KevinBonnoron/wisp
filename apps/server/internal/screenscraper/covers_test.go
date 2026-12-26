package screenscraper

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func TestNintendoCoverAfterScreenScraperMiss(t *testing.T) {
	oldID, oldPassword := devID, devPassword
	devID, devPassword = "test", "test"
	t.Cleanup(func() { devID, devPassword = oldID, oldPassword })

	for _, tc := range []struct {
		system, product, country, region, response string
	}{
		{"switch", "AXN7A", "US", "us", ""},
		{"switch", "ANVZA", "EN", "eu", `{"id":"42","systeme":{"id":"225"},"noms":[{"text":"Game"}],"medias":[]}`},
		{"wiiu", "AYCP01", "EN", "eu", `{"id":"42","systeme":{"id":"218"},"noms":[{"text":"Game"}],"medias":[{"type":"box-2D","url":"https://example.org/bad"}]}`},
		{"wiiu", "AMKP01", "EN", "eu", `{"id":"42","systeme":{"id":"18"},"noms":[{"text":"Game 2"}],"medias":[{"type":"box-2D","url":"https://example.org/bad"}]}`},
	} {
		t.Run(tc.product, func(t *testing.T) {
			var cover bytes.Buffer
			if err := png.Encode(&cover, image.NewRGBA(image.Rect(0, 0, 2, 3))); err != nil {
				t.Fatal(err)
			}
			files := fstest.MapFS{tc.system + "/coverM/" + tc.country + "/" + tc.product + ".jpg": {Data: cover.Bytes()}}
			if tc.response != "" {
				files["api2/jeuInfos.php"] = &fstest.MapFile{Data: []byte(`{"response":{"jeu":` + tc.response + `}}`)}
			}
			c := New(t.TempDir())
			c.spacing = 0
			c.httpClient.Transport = http.NewFileTransportFS(files)
			q := shortcuts.ArtworkQuery{System: tc.system, Product: tc.product, Name: "Game", RomName: "game.nsp"}
			icons, err := c.Resolve(t.Context(), q)
			if err != nil || len(icons) != 1 || icons[0].Region != tc.region || !strings.HasPrefix(icons[0].URL, CoversPath+"/") ||
				icons[0].BackdropURL == nil || *icons[0].BackdropURL != "" {
				t.Fatalf("missing local cover: %+v, %v", icons, err)
			}
			data, err := os.ReadFile(filepath.Join(c.coverDir, filepath.Base(icons[0].URL)))
			if err != nil || !bytes.Equal(cover.Bytes(), data) {
				t.Fatalf("wrong cached cover: %v", err)
			}
			q.Covers = []shortcuts.IconURL{{Region: "eu", URL: "/custom"}}
			if got, err := c.Resolve(t.Context(), q); err != nil || len(got) != 1 || got[0].URL != "/custom" {
				t.Fatalf("replaced existing cover: %+v, %v", got, err)
			}
		})
	}
}

func TestLandscapeArtwork(t *testing.T) {
	const base = "https://api.screenscraper.fr/api2/mediaJeu.php?systemeid=17&jeuid=42&media="
	g := game{ID: "42", Media: []media{
		{Type: "ss", Region: "us", URL: base + "ss"},
		{Type: "box-2D", Region: "us", URL: base + "box-2D(us)"},
		{Type: "box-2D", Region: "eu", URL: base + "box-2D(eu)"},
		{Type: "fanart", URL: base + "fanart"},
	}}
	g.System.ID = "17"
	for _, tc := range []struct {
		name       string
		fanartWide bool
		shotWide   bool
		want       string
	}{
		{"fanart before screenshot", true, true, "fanart"},
		{"landscape screenshot", false, true, "ss"},
		{"no landscape", false, false, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := New(t.TempDir())
			root := t.TempDir()
			if err := os.Mkdir(filepath.Join(root, "api2"), 0755); err != nil {
				t.Fatal(err)
			}
			c.httpClient.Transport = http.NewFileTransportFS(os.DirFS(root))
			local := map[string]string{}
			for _, m := range g.Media {
				w, h := 9, 16
				if m.Type == "fanart" && tc.fanartWide || m.Type == "ss" && tc.shotWide {
					w, h = h, w
				}
				f, err := os.Create(filepath.Join(root, "api2", "mediaJeu.php"))
				if err != nil {
					t.Fatal(err)
				}
				err = png.Encode(f, image.NewRGBA(image.Rect(0, 0, w, h)))
				f.Close()
				if err != nil {
					t.Fatal(err)
				}
				path, err := c.cacheCover(t.Context(), &g, m.URL)
				if err != nil {
					t.Fatal(err)
				}
				local[strings.TrimPrefix(m.URL, base)] = path
			}

			icons, err := c.cacheArtwork(t.Context(), &g, nil)
			if err != nil {
				t.Fatal(err)
			}
			if len(icons) != 2 || icons[0].URL != local["box-2D(us)"] || icons[1].URL != local["box-2D(eu)"] {
				t.Fatalf("regional covers changed: %v", icons)
			}
			if icons[0].BackdropURL == nil || *icons[0].BackdropURL != local[tc.want] || icons[1].BackdropURL != nil {
				t.Fatalf("expected only the first entry to carry backdrop %q", local[tc.want])
			}
			icons[0].BackdropURL = nil
			icons, err = c.cacheArtwork(t.Context(), &g, icons)
			if err != nil || icons[0].BackdropURL == nil || *icons[0].BackdropURL != local[tc.want] {
				t.Fatal("legacy covers should receive the same landscape result")
			}
			data, err := json.Marshal(icons)
			if err != nil || strings.Contains(string(data), "screenscraper") || strings.Count(string(data), `"backdropUrl"`) != 1 {
				t.Fatal("expected local artwork with exactly one backdrop field")
			}
		})
	}
}

func TestUnrelatedGameDoesNotReplaceArtwork(t *testing.T) {
	const mediaURL = "https://api.screenscraper.fr/api2/mediaJeu.php?systemeid=17&jeuid=42&media=box-2D"
	g := game{ID: "42"}
	g.System.ID = "17"
	name, err := g.mediaName(mediaURL)
	if err != nil {
		t.Fatal(err)
	}
	g.ID = "43"
	g.Media = []media{{Type: "box-2D", URL: strings.Replace(mediaURL, "jeuid=42", "jeuid=43", 1)}}
	if g.matchesCovers([]shortcuts.IconURL{{Region: "us", URL: CoversPath + "/" + name}}) {
		t.Fatal("accepted a different game on the same system")
	}
}

func TestExistingCoversWithoutMatchingArtwork(t *testing.T) {
	covers := []shortcuts.IconURL{{Region: "eu", URL: "/custom/eu"}, {Region: "us", URL: "/custom/us"}}
	c := New(t.TempDir())
	g := game{ID: "42", Media: []media{{Type: "box-2D", URL: "https://example.org/unused"}}}
	icons, err := c.cacheArtwork(t.Context(), &g, covers)
	if err != nil {
		t.Fatal(err)
	}
	if len(icons) != 2 || icons[0].URL != "/custom/eu" || icons[1].URL != "/custom/us" || icons[0].BackdropURL == nil || *icons[0].BackdropURL != "" {
		t.Fatalf("expected existing covers with a completed miss: %v", icons)
	}
}
