package api

import (
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/pocketbase/pocketbase/core"
)

const folderPageSize = 100

type folderListing struct {
	Path    string   `json:"path"`
	Folders []string `json:"folders"`
	Pages   int      `json:"pages"`
}

func adminFolders(roots []string) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		if e.Auth == nil || e.Auth.GetString("role") != "admin" {
			return e.ForbiddenError("admin role required", nil)
		}
		e.Response.Header().Set("Cache-Control", "no-store")
		query := e.Request.URL.Query()
		path := query.Get("path")
		page := 1
		if query.Has("page") {
			n, err := strconv.Atoi(query.Get("page"))
			if err != nil || n < 1 {
				return e.BadRequestError("expected a positive page", nil)
			}
			page = n
		}
		if !filepath.IsAbs(path) || filepath.Clean(path) != path || len(path) > 4096 {
			return e.BadRequestError("expected an absolute folder path", nil)
		}
		for _, root := range roots {
			if root != "/" && path != root && !strings.HasPrefix(path, root+"/") {
				continue
			}
			listing, err := listFolders(root, path, query.Get("q"), page)
			if errors.Is(err, fs.ErrNotExist) {
				return e.NotFoundError("folder unavailable", nil)
			}
			if err != nil {
				return e.ForbiddenError("cannot browse this folder", nil)
			}
			return e.JSON(http.StatusOK, listing)
		}
		return e.ForbiddenError("outside the configured folders", nil)
	}
}

func listFolders(base, path, filter string, page int) (folderListing, error) {
	root, err := os.OpenRoot(base)
	if err != nil {
		return folderListing{}, err
	}
	defer root.Close()

	// Catalog paths often don't exist until the app's first launch.
	for {
		rel, err := filepath.Rel(base, path)
		if err != nil || !filepath.IsLocal(rel) {
			return folderListing{}, fs.ErrPermission
		}
		dir, err := root.OpenRoot(rel)
		if errors.Is(err, fs.ErrNotExist) && path != base {
			path = filepath.Dir(path)
			continue
		}
		if err != nil {
			return folderListing{}, err
		}
		defer dir.Close()
		folder, err := dir.Open(".")
		if err != nil {
			return folderListing{}, err
		}
		defer folder.Close()
		filter = strings.ToLower(filter)
		names := []string{}
		for {
			entries, err := folder.ReadDir(512)
			if err == io.EOF {
				break
			}
			if err != nil {
				return folderListing{}, err
			}
			for _, entry := range entries {
				name := entry.Name()
				if entry.IsDir() && utf8.ValidString(name) && !strings.Contains(name, ":") && (filter == "" || strings.Contains(strings.ToLower(name), filter)) {
					names = append(names, name)
				}
			}
		}
		slices.Sort(names)
		pages := max(1, (len(names)+folderPageSize-1)/folderPageSize)
		start := (min(page, pages) - 1) * folderPageSize
		return folderListing{Path: path, Folders: names[start:min(start+folderPageSize, len(names))], Pages: pages}, nil
	}
}
