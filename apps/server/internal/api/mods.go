package api

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/mods"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func registerMods(se *core.ServeEvent, smgr *shortcuts.Manager, mmgr *mods.Manager) {
	auth := apis.RequireAuth("users")
	h := modsHandlers{shortcuts: smgr, mods: mmgr}

	se.Router.GET("/api/mods/shortcuts", h.moddable).Bind(auth)
	se.Router.GET("/api/shortcuts/{id}/mods", h.list).Bind(auth)
	se.Router.POST("/api/shortcuts/{id}/mods", h.install).Bind(auth)
	se.Router.POST("/api/shortcuts/{id}/mods/import", h.importArchive).Bind(auth, apis.BodyLimit(mods.MaxBytes))
	se.Router.PATCH("/api/shortcuts/{id}/mods/{mod}", h.update).Bind(auth)
	se.Router.DELETE("/api/shortcuts/{id}/mods/{mod}", h.remove).Bind(auth)
	se.Router.GET("/api/shortcuts/{id}/mod-search", h.search).Bind(auth)
	se.Router.GET("/api/shortcuts/{id}/mod-search/{mod}/files", h.files).Bind(auth)
}

type modsHandlers struct {
	shortcuts *shortcuts.Manager
	mods      *mods.Manager
}

func (h modsHandlers) shortcut(e *core.RequestEvent) (*core.Record, error) {
	rec, err := h.shortcuts.LoadShortcut(e.Request.PathValue("id"), e.Auth.Id)
	if err != nil {
		return nil, e.NotFoundError("shortcut not found", nil)
	}

	return rec, nil
}

func (h modsHandlers) moddable(e *core.RequestEvent) error {
	ids, err := h.mods.Moddable(e.Auth)
	if err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, ids)
}

func (h modsHandlers) list(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	state, err := h.mods.State(e.Request.Context(), e.Auth, shortcut)
	if err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, state)
}

func (h modsHandlers) search(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	query := e.Request.URL.Query()
	page, _ := strconv.Atoi(query.Get("page"))
	results, err := h.mods.Search(e.Request.Context(), e.Auth, shortcut, strings.TrimSpace(query.Get("q")), max(page, 1))
	if err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, results)
}

func (h modsHandlers) files(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	modID, err := strconv.Atoi(e.Request.PathValue("mod"))
	if err != nil {
		return e.BadRequestError("invalid mod id", nil)
	}

	files, err := h.mods.Files(e.Request.Context(), e.Auth, shortcut, modID)
	if err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, files)
}

func (h modsHandlers) install(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	var body struct {
		ModID  int `json:"modId"`
		FileID int `json:"fileId"`
	}
	if err := e.BindBody(&body); err != nil {
		slog.Warn("invalid mod installation request", "shortcut", shortcut.Id, "err", err)
		return e.BadRequestError("invalid payload", err)
	}

	install, err := h.mods.Install(e.Request.Context(), e.Auth, shortcut, body.ModID, body.FileID)
	if err != nil {
		return modsError(e, err, "mod", body.ModID, "file", body.FileID)
	}

	return e.JSON(http.StatusAccepted, install)
}

func (h modsHandlers) importArchive(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	// The server's own deadline would cut a large archive on a slow connection.
	if err := http.NewResponseController(e.Response).SetReadDeadline(time.Time{}); err != nil {
		return e.InternalServerError("mods failed", err)
	}

	install, err := h.mods.Import(e.Auth, shortcut, e.Request.URL.Query().Get("name"), e.Request.Body)
	if err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusAccepted, install)
}

func (h modsHandlers) update(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	var body struct {
		Enabled *bool `json:"enabled"`
	}
	if err := e.BindBody(&body); err != nil || body.Enabled == nil {
		return e.BadRequestError("enabled is required", err)
	}

	if err := h.mods.SetEnabled(e.Auth, shortcut, e.Request.PathValue("mod"), *body.Enabled); err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, map[string]any{"ok": true})
}

func (h modsHandlers) remove(e *core.RequestEvent) error {
	shortcut, err := h.shortcut(e)
	if err != nil {
		return err
	}

	if err := h.mods.Remove(e.Auth, shortcut, e.Request.PathValue("mod")); err != nil {
		return modsError(e, err)
	}

	return e.JSON(http.StatusOK, map[string]any{"ok": true})
}

func modsError(e *core.RequestEvent, err error, details ...any) error {
	if e.Request.Context().Err() == nil {
		slog.With("method", e.Request.Method, "path", e.Request.URL.Path, "err", err).Warn("mods request failed", details...)
	}
	switch {
	case errors.Is(err, mods.ErrUnavailable), errors.Is(err, mods.ErrModNotFound), errors.Is(err, mods.ErrFileNotFound):
		return e.NotFoundError(err.Error(), nil)
	case errors.Is(err, mods.ErrBusy):
		return e.Error(http.StatusConflict, err.Error(), nil)
	case errors.Is(err, mods.ErrUnusableArchive):
		return e.BadRequestError(err.Error(), nil)
	case errors.Is(err, mods.ErrSource):
		return e.Error(http.StatusBadGateway, mods.ErrSource.Error(), nil)
	}

	return e.InternalServerError("mods failed", err)
}
