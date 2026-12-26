package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// The field was added to 1700000005 after some databases had already run it.
func init() {
	m.Register(func(app core.App) error {
		collection, err := app.FindCollectionByNameOrId("app_shortcuts")
		if err != nil {
			return err
		}

		if collection.Fields.GetByName("metadata") != nil {
			return nil
		}

		collection.Fields.Add(&core.JSONField{Name: "metadata", MaxSize: 1 << 14})
		return app.Save(collection)
	}, nil)
}
