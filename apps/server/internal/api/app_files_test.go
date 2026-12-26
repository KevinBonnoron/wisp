package api

import (
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/apis"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/sessions"
)

func TestPersonalFileReplacement(t *testing.T) {
	h := appFiles{dataRoot: t.TempDir()}
	f := sessions.AppFile{
		AppFile: catalog.AppFile{ID: "title-keys", Path: "keys/title.keys", MaxBytes: 8},
		Root:    filepath.Join(h.dataRoot, "users", "one", "eden"), UID: os.Getuid(), GID: os.Getgid(),
	}
	if got := h.status(f); !got.Available || got.Present {
		t.Fatalf("before first launch: %+v", got)
	}
	dir, err := f.OpenFolder(h.dataRoot, h.roots, true)
	if err != nil {
		t.Fatal(err)
	}
	defer dir.Close()
	if err := saveAppFile(dir, f, strings.NewReader("original")); err != nil {
		t.Fatal(err)
	}
	for data, want := range map[string]error{"": io.ErrUnexpectedEOF, "too large": apis.ErrRequestEntityTooLarge} {
		if err := saveAppFile(dir, f, strings.NewReader(data)); !errors.Is(err, want) {
			t.Fatalf("invalid replacement: %v", err)
		}
	}
	if data, err := dir.ReadFile("title.keys"); err != nil || string(data) != "original" {
		t.Fatalf("lost original: %q, %v", data, err)
	}
	if got := h.status(f); !got.Present || !got.Managed {
		t.Fatalf("after upload: %+v", got)
	}
	if err := os.Symlink("one", filepath.Join(h.dataRoot, "users", "two")); err != nil {
		t.Fatal(err)
	}
	f.Root = filepath.Join(h.dataRoot, "users", "two", "eden")
	if got := h.status(f); got.Available || got.Present {
		t.Fatalf("other profile visible via link: %+v", got)
	}
	if _, err := f.OpenFolder(h.dataRoot, h.roots, true); err == nil {
		t.Fatal("allowed a write through a link to another profile")
	}
}

func TestSharedFileOverlayRequiresExactName(t *testing.T) {
	nas := t.TempDir()
	h := appFiles{dataRoot: t.TempDir(), roots: []string{nas}}
	f := sessions.AppFile{
		AppFile: catalog.AppFile{Path: "prod.keys", SingleFile: true},
		Root:    nas, Shared: true, External: true,
	}
	if !validFilename(f, "prod.keys") {
		t.Fatal("declared upload name rejected")
	}
	for _, name := range []string{"title.keys", "other.keys", "PROD.KEYS", "../prod.keys"} {
		if validFilename(f, name) {
			t.Errorf("unexpectedly accepted %q", name)
		}
	}
	if err := os.WriteFile(filepath.Join(nas, "title.keys"), []byte("other"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := h.status(f); !got.Available || got.Present {
		t.Fatalf("unrelated file counted as present: %+v", got)
	}
	if err := os.WriteFile(filepath.Join(nas, "prod.keys"), []byte("shared"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := h.status(f); !got.Available || !got.Present || got.Managed {
		t.Fatalf("exact NAS file: %+v", got)
	}
}

func TestSharedBIOSFolder(t *testing.T) {
	nas := t.TempDir()
	h := appFiles{dataRoot: t.TempDir()}
	f := sessions.AppFile{AppFile: catalog.AppFile{ID: "bios", Path: "bios.bin"}, Root: nas, Shared: true, External: true}
	if got := h.status(f); got.Available {
		t.Fatal("unconfigured NAS should not be inspected")
	}
	h.roots = []string{nas}
	if err := os.WriteFile(filepath.Join(nas, "console.BIN"), []byte("test"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := h.status(f); !got.Available || !got.Present || got.Managed {
		t.Fatalf("existing NAS BIOS: %+v", got)
	}
	if _, err := f.OpenFolder(h.dataRoot, h.roots, true); err == nil {
		t.Fatal("allowed upload into NAS folder")
	}
	for _, name := range []string{"../console.bin", "", "image.bin.exe", ".bin"} {
		if validFilename(f, name) {
			t.Errorf("unexpectedly accepted %q", name)
		}
	}
}
