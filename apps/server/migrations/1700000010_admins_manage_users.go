package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"
)

func init() {
	setRules := func(app core.App, selfOrAdmin string, manage *string) error {
		users, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}

		users.UpdateRule = types.Pointer(selfOrAdmin)
		users.DeleteRule = types.Pointer(selfOrAdmin)
		users.ManageRule = manage
		return app.Save(users)
	}

	m.Register(func(app core.App) error {
		return setRules(app, "id = @request.auth.id || @request.auth.role = 'admin'", types.Pointer("@request.auth.role = 'admin'"))
	}, func(app core.App) error {
		return setRules(app, "id = @request.auth.id", nil)
	})
}
