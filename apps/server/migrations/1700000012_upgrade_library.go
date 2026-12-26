package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

const RestoreLibrariesKey = "wisp.restoreLibraries"

func init() {
	m.Register(func(app core.App) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		if users.Fields.GetByName("region") == nil {
			users.Fields.Add(&core.SelectField{Name: "region", Values: []string{"eu", "us", "jp", "wor"}, MaxSelect: 1})
			if err := app.Save(users); err != nil {
				return err
			}
		}

		apps, err := app.FindCollectionByNameOrId("apps")
		if err != nil {
			return err
		}
		if apps.Fields.GetByName("version") == nil {
			apps.Fields.Add(&core.TextField{Name: "version", Max: 64})
			apps.Fields.GetByName("spec").(*core.JSONField).Required = false
			if err := app.Save(apps); err != nil {
				return err
			}
		}

		games, err := app.FindCollectionByNameOrId("app_shortcuts")
		if err != nil {
			return err
		}
		parent := games.Fields.GetByName("parentApp")
		if parent == nil {
			return nil
		}

		parent.SetName("app")
		games.Fields.RemoveByName("source")
		games.Fields.Add(&core.JSONField{Name: "iconUrls", MaxSize: 1 << 14}, &core.BoolField{Name: "hidden"})
		games.RemoveIndex("idx_app_shortcuts_user_parent")
		games.AddIndex("idx_app_shortcuts_unique", true, "`user`, `app`, `externalId`", "")
		games.AddIndex("idx_app_shortcuts_user_app", false, "`user`, `app`", "")
		games.UpdateRule = types.Pointer("user = @request.auth.id")
		if err := app.Save(games); err != nil {
			return err
		}

		if _, err := app.DB().NewQuery(`
			UPDATE app_shortcuts SET iconUrls = json_array(json_object('region', 'wor', 'url', iconUrl))
			WHERE iconUrl != ''
		`).Execute(); err != nil {
			return err
		}
		games.Fields.RemoveByName("iconUrl")
		if err := app.Save(games); err != nil {
			return err
		}

		app.Store().Set(RestoreLibrariesKey, true)
		return nil
	}, nil)
}
