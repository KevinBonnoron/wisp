package sessions

import (
	"path/filepath"

	"github.com/KevinBonnoron/wisp/internal/catalog"
)

const (
	libraryMount   = "/wisp-library"
	sharedManifest = libraryMount + "/library.json"
)

func (m *Manager) configureSharedLibrary(appID string, spec *catalog.Spec) {
	spec.Volumes = append(spec.Volumes, catalog.Volume{
		ID: "wisp-library", Scope: "shared", Mode: "rw", ContainerPath: libraryMount,
		HostPath: filepath.Join(m.cfg.DataRoot, "libraries", appID),
	})
	if spec.Container.Env == nil {
		spec.Container.Env = make(map[string]string)
	}
	spec.Container.Env["WISP_LIBRARY_OUTPUT"] = sharedManifest
	spec.Container.Env["WISP_LIBRARY_CACHE"] = libraryMount + "/hashes.json"
}
