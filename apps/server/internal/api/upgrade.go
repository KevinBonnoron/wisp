package api

import (
	"errors"
	"net/http"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/sessions"
)

func appUpgrade(mgr *sessions.Manager) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if e.Auth.GetString("role") != "admin" {
			return e.ForbiddenError("admin role required", nil)
		}
		e.Response.Header().Set("Cache-Control", "no-store")
		var request *sessions.UpgradePlan
		if e.Request.Method == http.MethodPost {
			request = &sessions.UpgradePlan{}
			if err := e.BindBody(request); err != nil || request.To == "" {
				return e.BadRequestError("invalid configuration upgrade", nil)
			}
		}
		preview, err := mgr.Upgrade(e.Request.Context(), e.Request.PathValue("id"), request)
		switch {
		case errors.Is(err, sessions.ErrAppNotFound):
			return e.NotFoundError("app not found", nil)
		case errors.Is(err, sessions.ErrUpgradeConflict):
			return e.Error(http.StatusConflict, err.Error(), nil)
		case errors.Is(err, sessions.ErrUpgradeConfig):
			return e.BadRequestError(err.Error(), nil)
		case err != nil:
			return e.InternalServerError("configuration upgrade failed", err)
		case request != nil:
			return e.NoContent(http.StatusNoContent)
		default:
			return e.JSON(http.StatusOK, preview)
		}
	}
}
