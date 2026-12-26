package shortcuts

import (
	"path"
	"regexp"
	"strings"
)

var coreName = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

// SharedROMParams rebuilds the launch environment from a manifest writable by other profiles.
func SharedROMParams(slug string, params map[string]string) map[string]string {
	file := params["SHORTCUT_PATH"]
	if !strings.HasPrefix(file, "/roms/") || path.Clean(file) != file || strings.ContainsRune(file, 0) {
		return nil
	}
	out := map[string]string{"LAUNCHER": slug, "SHORTCUT_PATH": file}
	if slug == "retroarch" {
		core := params["RETROARCH_CORE"]
		if !coreName.MatchString(core) {
			return nil
		}
		out["RETROARCH_CORE"] = core
	}
	return out
}
