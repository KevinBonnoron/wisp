package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(func(app core.App) error {
		collection, err := app.FindCollectionByNameOrId("app_shortcuts")
		if err != nil {
			return err
		}

		collection.Fields.Add(&core.DateField{Name: "lastLaunchedAt"})
		return app.Save(collection)
	}, func(app core.App) error {
		collection, err := app.FindCollectionByNameOrId("app_shortcuts")
		if err != nil {
			return err
		}

		collection.Fields.RemoveByName("lastLaunchedAt")
		return app.Save(collection)
	})
}
