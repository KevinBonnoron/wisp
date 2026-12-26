package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"

	"github.com/KevinBonnoron/wisp/internal/config"
)

func TestAdminFoldersRoot(t *testing.T) {
	data := t.TempDir()
	nas := t.TempDir()
	other := t.TempDir()
	cfg := config.Config{
		HTTPAddr:    "127.0.0.1:8080",
		DataRoot:    data,
		BrowseRoots: []string{"/", "/mnt/..", nas},
	}
	want := []string{filepath.Join(data, "shared"), nas}
	if got := cfg.FolderRoots(); !slices.Equal(got, want) {
		t.Fatalf("production roots: %v, want %v", got, want)
	}

	check := func(role, path string, status int) {
		t.Helper()
		rec := httptest.NewRecorder()
		e := &core.RequestEvent{Auth: core.NewRecord(core.NewAuthCollection("users"))}
		e.Auth.Set("role", role)
		e.Request = httptest.NewRequest(http.MethodGet, "/?path="+url.QueryEscape(path), nil)
		e.Response = rec
		err := adminFolders(cfg.FolderRoots())(e)
		if status != http.StatusOK {
			if apiErr, ok := err.(*router.ApiError); !ok || apiErr.Status != status {
				t.Fatalf("%s browsing %q: expected %d, got %v", role, path, status, err)
			}
			return
		}
		if err != nil {
			t.Fatal(err)
		}
		var listing folderListing
		if err := json.Unmarshal(rec.Body.Bytes(), &listing); err != nil || listing.Path != path {
			t.Fatalf("browsing %q: got %q, %v", path, listing.Path, err)
		}
	}

	check("admin", "/", http.StatusForbidden)
	check("admin", other, http.StatusForbidden)
	check("admin", nas, http.StatusOK)

	cfg.DevBrowseRoot = true
	check("admin", "/", http.StatusOK)
	check("admin", other, http.StatusOK)
	check("admin", "//", http.StatusBadRequest)
	check("user", "/", http.StatusForbidden)

	cfg.HTTPAddr = ":8080"
	check("admin", "/", http.StatusForbidden)
}

func TestFilterAcrossFolderPages(t *testing.T) {
	base := t.TempDir()
	for i := 0; i <= folderPageSize; i++ {
		if err := os.Mkdir(filepath.Join(base, fmt.Sprintf("Game %03d", i)), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	last := fmt.Sprintf("Game %03d", folderPageSize)
	page, err := listFolders(base, base, "", 2)
	if err != nil || page.Pages != 2 || !slices.Equal(page.Folders, []string{last}) {
		t.Fatalf("last page: %+v, %v", page, err)
	}
	found, err := listFolders(base, base, strings.ToLower(last), 1)
	if err != nil || found.Pages != 1 || !slices.Equal(found.Folders, []string{last}) {
		t.Fatalf("filtered: %+v, %v", found, err)
	}
}

func TestListFolders(t *testing.T) {
	base := t.TempDir()
	games := filepath.Join(base, "Jeux & ROMs")
	for _, name := range []string{"PS2", "Arcade"} {
		if err := os.MkdirAll(filepath.Join(games, name), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(games, "game.iso"), nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(t.TempDir(), filepath.Join(games, "external")); err != nil {
		t.Fatal(err)
	}

	got, err := listFolders(base, filepath.Join(games, "new", "roms"), "", 1)
	if err != nil || got.Path != games || !slices.Equal(got.Folders, []string{"Arcade", "PS2"}) {
		t.Fatalf("nearest existing folder: %+v, %v", got, err)
	}
	for _, path := range []string{filepath.Dir(base), filepath.Join(games, "external"), filepath.Join(games, "game.iso")} {
		if _, err := listFolders(base, path, "", 1); err == nil {
			t.Errorf("unexpectedly listed %s", path)
		}
	}
}
