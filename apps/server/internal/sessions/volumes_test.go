package sessions

import (
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/config"
)

func TestSharedBIOSAndPrivateConfigBinds(t *testing.T) {
	t.Setenv("PUID", strconv.Itoa(os.Getuid()))
	t.Setenv("PGID", strconv.Itoa(os.Getgid()))
	m := &Manager{cfg: config.Config{DataRoot: t.TempDir()}, hostDataRoot: "/host/wisp"}
	bios := catalog.Volume{ID: "bios", Scope: "shared", ContainerPath: "/bios", Mode: "ro"}
	profile := catalog.Volume{ID: "config", Scope: "perUser", ContainerPath: "/config", HostPath: "pcsx2", Mode: "rw"}
	for source, host := range map[string]string{
		filepath.Join(m.cfg.DataRoot, "shared/bios/ps2"): "/host/wisp/shared/bios/ps2",
		"/mnt/nas/BIOS": "/mnt/nas/BIOS",
	} {
		bios.HostPath = source
		spec := &catalog.Spec{Volumes: []catalog.Volume{bios, profile}}
		for _, id := range []string{"one", "two"} {
			user := core.NewRecord(core.NewAuthCollection("users"))
			user.Id = id
			binds, err := m.buildBinds(spec, user)
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Contains(binds, host+":/bios:ro") || !slices.Contains(binds, "/host/wisp/users/"+id+"/pcsx2:/config:rw") {
				t.Errorf("incorrect mounts for %s: %v", id, binds)
			}
		}
	}
}

func TestWritableOutsideRoot(t *testing.T) {
	binds := []string{
		"/srv/wisp/data/users/u1/steam:/config:rw",
		"/mnt/nas/steam/downloading:/config/downloading:rw",
		"/mnt/nas/roms:/roms:ro",
		"/srv/wisp/database:/database:rw",
	}
	if got, want := writableOutsideRoot(binds, "/srv/wisp/data"), []string{"/config/downloading", "/database"}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestHostSidePath(t *testing.T) {
	m := &Manager{cfg: config.Config{DataRoot: "/data"}, hostDataRoot: "/srv/wisp/data"}
	for in, want := range map[string]string{
		"/data/shared/roms": "/srv/wisp/data/shared/roms",
		"/database/roms":    "/database/roms",
		"/mnt/nas/roms":     "/mnt/nas/roms",
		"":                  "",
	} {
		if got := m.hostSidePath(in); got != want {
			t.Errorf("hostSidePath(%q) = %q, want %q", in, got, want)
		}
	}
}
