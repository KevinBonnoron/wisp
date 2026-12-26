package screenscraper

import (
	"encoding/json"
	"testing"
)

const sampleResponse = `{
  "response": {
    "jeu": {
      "id": "1234",
      "medias": [
        {"type": "ss", "region": "us", "url": "https://ss/screenshot.png", "format": "png"},
        {"type": "box-2D", "region": "us", "url": "https://ss/box-us.png", "format": "png"},
        {"type": "box-2D", "region": "eu", "url": "https://ss/box-eu.png", "format": "png"},
        {"type": "box-3D", "region": "us", "url": "https://ss/box3d-us.png", "format": "png"},
        {"type": "mixrbv2", "region": "jp", "url": "https://ss/mix-jp.png", "format": "png"},
        {"type": "wheel", "region": "wor", "url": "https://ss/wheel-wor.png", "format": "png"}
      ]
    }
  }
}`

func TestResponseToIconURLs(t *testing.T) {
	var raw apiResponse
	if err := json.Unmarshal([]byte(sampleResponse), &raw); err != nil {
		t.Fatal(err)
	}

	icons := raw.Response.Game.toIconURLs()
	if len(icons) != 2 || icons[0].URL != "https://ss/box-us.png" || icons[1].URL != "https://ss/box-eu.png" {
		t.Fatalf("expected only regional 2D covers, got %v", icons)
	}
}

func TestRejectNonCoverMedia(t *testing.T) {
	g := game{Media: []media{{Type: "mixrbv2", URL: "/mix"}, {Type: "ss", URL: "/capture"}, {Type: "wheel", URL: "/logo"}}}
	if got := g.toIconURLs(); len(got) != 0 {
		t.Fatalf("used non-cover media: %v", got)
	}
}

func TestSystemIDLookup(t *testing.T) {
	if id, ok := systemIDFor("psx"); !ok || id != "57" {
		t.Errorf("psx -> %q ok=%v, want 57", id, ok)
	}

	if id, ok := systemIDFor("PSX "); !ok || id != "57" {
		t.Errorf("normalisation failed: %q ok=%v", id, ok)
	}

	if _, ok := systemIDFor("unknown-system"); ok {
		t.Errorf("expected unknown system to return ok=false")
	}
}
