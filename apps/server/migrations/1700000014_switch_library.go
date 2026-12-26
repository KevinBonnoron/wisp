package migrations

import (
	"image"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	_ "golang.org/x/image/webp"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func init() {
	m.Register(func(app core.App) error {
		app.Store().Set(RestoreLibrariesKey, true)
		var games []*core.Record
		err := app.RecordQuery("app_shortcuts").AndWhere(dbx.NewExp(`
			json_extract(nullif(metadata, ''), '$.platform') = 'switch'
			AND json_array_length(nullif(iconUrls, '')) > 1`)).All(&games)
		if err != nil {
			return err
		}
		for _, game := range games {
			var icons []shortcuts.IconURL
			if err := game.UnmarshalJSONField("iconUrls", &icons); err != nil {
				return err
			}
			covers := switchCovers(filepath.Join(app.DataDir(), "covers"), icons)
			if len(covers) < len(icons) {
				game.Set("iconUrls", covers)
				if err := app.Save(game); err != nil {
					return err
				}
			}
		}
		return nil
	}, nil)
}

// Legacy cache entries only retain the region, not the ScreenScraper media type.
func switchCovers(dir string, icons []shortcuts.IconURL) []shortcuts.IconURL {
	var covers []shortcuts.IconURL
	for _, icon := range icons {
		name, local := strings.CutPrefix(icon.URL, "/api/covers/")
		if !local || !filepath.IsLocal(name) || filepath.Base(name) != name {
			return icons
		}
		file, err := os.Open(filepath.Join(dir, name))
		if err != nil {
			continue
		}
		cfg, _, err := image.DecodeConfig(file)
		file.Close()
		if err == nil && cfg.Height > cfg.Width {
			covers = append(covers, icon)
		}
	}
	if len(covers) == 0 {
		return icons
	}
	covers[0].BackdropURL = icons[0].BackdropURL
	return covers
}
