package main

import (
	"strings"

	validation "github.com/pocketbase/ozzo-validation/v4"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/spf13/cast"

	"github.com/KevinBonnoron/wisp/internal/api"
	"github.com/KevinBonnoron/wisp/internal/config"
)

const roleAdmin = "admin"

func registerUserHooks(app core.App, cfg config.Config) {
	// In the kiosk model every user tile must expose enough info for the picker to
	// submit a working auth-with-password call (i.e. the email). Force-enable
	// emailVisibility on every users record, so admins don't have to remember the checkbox.
	// Also: the first user to sign up gets the admin role automatically; everyone after
	// is a player. The admin curates the global app catalog.
	app.OnRecordCreate("users").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("emailVisibility", true)
		if e.Record.GetString("name") == "" {
			localPart, _, _ := strings.Cut(e.Record.Email(), "@")
			e.Record.Set("name", localPart)
		}

		if e.Record.GetString("role") == "" {
			total, err := e.App.CountRecords("users")
			if err != nil {
				return err
			}

			if total == 0 {
				e.Record.Set("role", roleAdmin)
			} else {
				e.Record.Set("role", "player")
			}
		}

		return e.Next()
	})
	app.OnRecordUpdate("users").BindFunc(func(e *core.RecordEvent) error {
		e.Record.Set("emailVisibility", true)
		return e.Next()
	})

	// Collection rules can't protect a single field: without these, anyone could make
	// themselves an admin.
	app.OnRecordCreateRequest("users").BindFunc(func(e *core.RecordRequestEvent) error {
		if !e.Collection.PasswordAuth.Enabled && !e.HasSuperuserAuth() {
			return e.ForbiddenError("local accounts are disabled", nil)
		}
		if managesUsers(e.RequestEvent) {
			return e.Next()
		}

		total, err := e.App.CountRecords("users")
		if err != nil {
			return err
		}

		if !cfg.AllowRegistration && total > 0 {
			return apis.NewForbiddenError("registration is disabled", nil)
		}

		e.Record.Set("role", "")
		return e.Next()
	})
	app.OnRecordUpdateRequest("users").BindFunc(func(e *core.RecordRequestEvent) error {
		previous := e.Record.Original().GetString("role")
		if !managesUsers(e.RequestEvent) {
			e.Record.Set("role", previous)
		}

		if previous == roleAdmin && e.Record.GetString("role") != roleAdmin {
			if err := requireOtherAdmin(e); err != nil {
				return err
			}
		}

		if err := requireOwnPassword(e); err != nil {
			return err
		}

		return e.Next()
	})
	app.OnRecordDeleteRequest("users").BindFunc(func(e *core.RecordRequestEvent) error {
		if e.Record.GetString("role") == roleAdmin {
			if err := requireOtherAdmin(e); err != nil {
				return err
			}
		}

		return e.Next()
	})
}

func managesUsers(e *core.RequestEvent) bool {
	return e.HasSuperuserAuth() || e.Auth != nil && e.Auth.Collection().Name == "users" && e.Auth.GetString("role") == roleAdmin
}

// PocketBase stops asking admins for the current password, even their own, because
// they can manage every account.
func requireOwnPassword(e *core.RecordRequestEvent) error {
	original := e.Record.Original()
	isSelf := e.Auth != nil && e.Auth.Collection().Name == "users" && e.Auth.Id == e.Record.Id
	if e.Record.GetString("password:hash") == original.GetString("password:hash") {
		return nil
	}
	if !e.Collection.PasswordAuth.Enabled && !e.HasSuperuserAuth() {
		return e.ForbiddenError("local passwords are disabled", nil)
	}
	if !isSelf {
		return nil
	}

	info, err := e.RequestInfo()
	if err != nil {
		return err
	}

	// A form sends a password made of digits as a number.
	if !original.ValidatePassword(cast.ToString(info.Body["oldPassword"])) {
		return apis.NewBadRequestError("Failed to update record.", validation.Errors{
			"oldPassword": validation.NewError("validation_invalid_old_password", "Missing or invalid old password."),
		})
	}

	return nil
}

func requireOtherAdmin(e *core.RecordRequestEvent) error {
	if e.HasSuperuserAuth() {
		return nil
	}

	return api.RequireOtherAdmin(e.App, e.Collection, e.Record.Id)
}
