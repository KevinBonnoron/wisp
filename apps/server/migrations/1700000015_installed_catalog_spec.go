package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		apps, err := app.FindCollectionByNameOrId("apps")
		if err != nil {
			return err
		}
		apps.Fields.Add(&core.JSONField{Name: "catalogSpec", MaxSize: 1 << 20})
		return app.Save(apps)
	}, func(app core.App) error {
		apps, err := app.FindCollectionByNameOrId("apps")
		if err != nil {
			return err
		}
		apps.Fields.RemoveByName("catalogSpec")
		return app.Save(apps)
	})
}
