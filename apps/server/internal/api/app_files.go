package api

import (
	"crypto/rand"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/sessions"
)

type appFiles struct {
	sessions *sessions.Manager
	dataRoot string
	roots    []string
}

type fileStatus struct {
	ID        string `json:"id"`
	Present   bool   `json:"present"`
	Managed   bool   `json:"managed"`
	Available bool   `json:"available"`
}

func registerAppFiles(se *core.ServeEvent, mgr *sessions.Manager, roots []string) {
	dataRoot, _ := mgr.DataRoots()
	h := appFiles{sessions: mgr, dataRoot: dataRoot, roots: roots}
	auth := apis.RequireAuth("users")
	se.Router.GET("/api/apps/{id}/files", h.handle).Bind(auth)
	se.Router.PUT("/api/apps/{id}/files/{slot}", h.handle).Bind(auth)
	se.Router.DELETE("/api/apps/{id}/files/{slot}", h.handle).Bind(auth)
}

func (h appFiles) handle(e *core.RequestEvent) error {
	e.Response.Header().Set("Cache-Control", "no-store")
	files, err := h.sessions.AppFiles(e.Request.PathValue("id"), e.Auth)
	if errors.Is(err, sessions.ErrAppNotFound) {
		return e.NotFoundError("app not found", nil)
	}
	if err != nil {
		return e.BadRequestError("cannot resolve app folders", nil)
	}
	if e.Request.Method == http.MethodGet {
		states := make([]fileStatus, 0, len(files))
		for _, f := range files {
			states = append(states, h.status(f))
		}
		return e.JSON(http.StatusOK, map[string]any{"files": states})
	}
	for _, f := range files {
		if f.ID != e.Request.PathValue("slot") {
			continue
		}
		if f.External {
			return e.ForbiddenError("external folders are read-only", nil)
		}
		put := e.Request.Method == http.MethodPut
		if put {
			name, err := url.PathUnescape(e.Request.Header.Get("X-File-Name"))
			if err != nil || !validFilename(f, name) || e.Request.ContentLength == 0 {
				return e.BadRequestError("invalid app file", nil)
			}
			if e.Request.ContentLength > f.MaxBytes {
				return apis.ErrRequestEntityTooLarge
			}
		}
		dir, err := f.OpenFolder(h.dataRoot, h.roots, put)
		if err != nil {
			return e.ForbiddenError("app folder unavailable", nil)
		}
		defer dir.Close()
		name := filepath.Base(f.Path)
		info, err := f.Info(dir)
		if err != nil {
			return e.ForbiddenError("invalid app file destination", nil)
		}
		if put {
			err = saveAppFile(dir, f, e.Request.Body)
		} else if info == nil {
			return e.NotFoundError("file not found", nil)
		} else {
			err = dir.Remove(name)
		}
		switch {
		case err == nil:
			return e.NoContent(http.StatusNoContent)
		case errors.Is(err, fs.ErrNotExist):
			return e.NotFoundError("file not found", nil)
		case errors.Is(err, apis.ErrRequestEntityTooLarge):
			return apis.ErrRequestEntityTooLarge
		case errors.Is(err, io.ErrUnexpectedEOF):
			return e.BadRequestError("empty or incomplete file", nil)
		default:
			return e.InternalServerError("cannot update app file", err)
		}
	}
	return e.NotFoundError("unknown app file", nil)
}

func validFilename(f sessions.AppFile, name string) bool {
	if name == "" || strings.ContainsAny(name, "/\\:\x00") {
		return false
	}
	if f.SingleFile {
		return name == filepath.Base(f.Path)
	}
	if f.Shared {
		return len(name) > len(filepath.Ext(name)) && strings.EqualFold(filepath.Ext(name), filepath.Ext(f.Path))
	}
	return strings.EqualFold(name, filepath.Base(f.Path))
}

func (h appFiles) status(f sessions.AppFile) fileStatus {
	state := fileStatus{ID: f.ID}
	dir, err := f.OpenFolder(h.dataRoot, h.roots, false)
	if err != nil {
		state.Available = !f.External && errors.Is(err, fs.ErrNotExist)
		return state
	}
	defer dir.Close()
	info, err := f.Info(dir)
	if err != nil {
		return state
	}
	state.Available = true
	state.Managed = !f.External && info != nil
	state.Present = info != nil && info.Size() > 0
	if !f.Shared || f.SingleFile || state.Present {
		return state
	}
	entries, err := fs.ReadDir(dir.FS(), ".")
	if err != nil {
		state.Available = false
		return state
	}
	for _, entry := range entries {
		if !validFilename(f, entry.Name()) {
			continue
		}
		if info, err := entry.Info(); err == nil && info.Mode().IsRegular() && info.Size() > 0 {
			state.Present = true
			break
		}
	}
	return state
}

func saveAppFile(dir *os.Root, f sessions.AppFile, body io.Reader) error {
	tmp := ".upload-" + rand.Text()
	out, err := dir.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer dir.Remove(tmp)
	n, err := io.Copy(out, io.LimitReader(body, f.MaxBytes+1))
	if err == nil {
		err = out.Chown(f.UID, f.GID)
	}
	closeErr := out.Close()
	switch {
	case err != nil:
		return err
	case closeErr != nil:
		return closeErr
	case n == 0:
		return io.ErrUnexpectedEOF
	case n > f.MaxBytes:
		return apis.ErrRequestEntityTooLarge
	}
	return dir.Rename(tmp, filepath.Base(f.Path))
}
