package migrations

import (
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The official catalog moved from its own repository into the wisp binary, then
// wisp moved out of its GitHub organization.
func init() {
	m.Register(func(app core.App) error {
		_, err := app.DB().Update(
			"apps",
			dbx.Params{"catalogSource": "https://github.com/KevinBonnoron/wisp"},
			dbx.In("catalogSource", "https://raw.githubusercontent.com/wisp-hq/apps/main", "https://github.com/wisp-hq/wisp"),
		).Execute()
		return err
	}, nil)
}
