package screenscraper

import (
	"sort"
	"strings"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

// apiResponse mirrors the slice of the screenscraper JSON we care about. The
// real payload carries dozens of localised string tables and per-region
// scores; we ignore them and lean on the `medias` array, which is the only
// thing the UI consumes.
type apiResponse struct {
	Response struct {
		Game game `json:"jeu"`
	} `json:"response"`
}

type game struct {
	Names []struct {
		Text string `json:"text"`
	} `json:"noms"`
	ID     string  `json:"id"`
	Media  []media `json:"medias"`
	System struct {
		ID string `json:"id"`
	} `json:"systeme"`
}

type media struct {
	Type   string `json:"type"`
	Region string `json:"region"`
	URL    string `json:"url"`
	Format string `json:"format"`
}

// preferredMediaTypes lists the cover-art types we try, in order. box-2D is
// the cleanest tile artwork; the others are fallbacks for systems / regions
// that lack a 2D scan.
var preferredMediaTypes = []string{
	"box-2D",
	"box-3D",
}

// regionRank decides which IconURL ends up first in the result. The client
// always picks the first entry by default, so we want the most universal
// region at index 0 — "wor" if present, then a stable continental order.
var regionRank = map[string]int{
	"wor": 0,
	"us":  1,
	"eu":  2,
	"jp":  3,
}

func (g *game) toIconURLs() []shortcuts.IconURL {
	picked := pickCoverByRegion(g.Media)
	if len(picked) == 0 {
		return nil
	}

	out := make([]shortcuts.IconURL, 0, len(picked))
	for region, url := range picked {
		out = append(out, shortcuts.IconURL{Region: region, URL: url})
	}

	sort.SliceStable(out, func(i, j int) bool {
		return rankRegion(out[i].Region) < rankRegion(out[j].Region)
	})

	return out
}

// Region preference must not replace a real cover with a logo or a montage.
func pickCoverByRegion(items []media) map[string]string {
	chosen := make(map[string]string)
	best := len(preferredMediaTypes)
	for _, it := range items {
		if it.URL == "" {
			continue
		}

		rank := mediaTypeRank(it.Type)
		if rank == -1 || rank > best {
			continue
		}
		if rank < best {
			clear(chosen)
			best = rank
		}

		region := strings.ToLower(it.Region)
		if region == "" {
			region = "wor"
		}

		if _, ok := chosen[region]; !ok {
			chosen[region] = it.URL
		}
	}

	return chosen
}

func mediaTypeRank(t string) int {
	for i, want := range preferredMediaTypes {
		if t == want {
			return i
		}
	}

	return -1
}

func rankRegion(r string) int {
	if v, ok := regionRank[strings.ToLower(r)]; ok {
		return v
	}

	return 100
}
