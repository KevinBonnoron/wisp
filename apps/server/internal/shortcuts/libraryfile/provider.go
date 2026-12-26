package libraryfile

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

// ProviderType is the value the app.json must set for `features.shortcuts.provider`.
const ProviderType = "library-file"

// library is the on-disk format we expect at ContainerPath. It is intentionally
// a thin serialisation of the in-memory shortcuts.Shortcut slice so launcher
// images can generate it with a one-liner from any scripting language — the
// only contract is "valid JSON, version: 1, shortcuts: [...]".
type library struct {
	Version   int    `json:"version"`
	Shortcuts []item `json:"shortcuts"`
}

type item struct {
	ExternalID   string            `json:"externalId"`
	Name         string            `json:"name"`
	IconURL      string            `json:"iconUrl,omitempty"`
	LaunchParams map[string]string `json:"launchParams,omitempty"`
	Metadata     map[string]string `json:"metadata,omitempty"`
}

// Provider imports the manifest produced by a launcher container.
type Provider struct{}

func New() *Provider { return &Provider{} }

func (p *Provider) Type() string { return ProviderType }

// WatchPaths returns the directory holding the library file. fsnotify can't
// watch a single file reliably (atomic renames break the watch), so we watch
// the parent dir and the reconciler filters events to the file we care about
// — that's enough; the manager re-scans on every event anyway.
func (p *Provider) WatchPaths(rootDir string, cfg shortcuts.ProviderConfig) []string {
	if rootDir == "" {
		return nil
	}

	return []string{filepath.Dir(rootDir)}
}

// HotLaunchCommand returns nil. No generic way for Wisp to ask an arbitrary
// launcher to switch content — the launch path is cold-start only, with
// RETROARCH_* (or equivalent) env vars set from launchParams.
func (p *Provider) HotLaunchCommand(_ map[string]string) []string {
	return nil
}

func readManifest(path string) ([]byte, error) {
	rel := filepath.Base(path)
	root, err := os.OpenRoot(filepath.Dir(path))
	if err != nil {
		return nil, err
	}
	defer root.Close()
	info, err := root.Lstat(rel)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, os.ErrPermission
	}
	return root.ReadFile(rel)
}

func readLibrary(path string) ([]item, error) {
	if path == "" {
		return nil, errors.New("library-file: containerPath must point at the library JSON")
	}

	data, err := readManifest(path)
	if err != nil {
		if os.IsNotExist(err) {
			// First-run case: the container hasn't generated the library yet.
			// Not an error — the next reconcile (after the container writes
			// the file) will pick it up via fsnotify.
			return nil, nil
		}

		return nil, fmt.Errorf("read library file: %w", err)
	}

	var lib library
	if err := json.Unmarshal(data, &lib); err != nil {
		return nil, fmt.Errorf("parse library file: %w", err)
	}

	for i := range lib.Shortcuts {
		it := &lib.Shortcuts[i]
		if it.Metadata["platform"] != "" {
			continue
		}
		if platform := it.platform(); platform != "" {
			if it.Metadata == nil {
				it.Metadata = make(map[string]string)
			}
			it.Metadata["platform"] = platform
		}
	}
	return lib.Shortcuts, nil
}

var manifestTitleID = regexp.MustCompile(`(?i)^(?:0005[0-9a-f]{12}|0[14][0-9a-f]{14})$`)

func (it item) platform() string {
	switch it.LaunchParams["LAUNCHER"] {
	case "cemu":
		return "wiiu"
	case "eden", "eden-nx2":
		return "switch"
	case "":
	default:
		return ""
	}
	if it.LaunchParams["STEAM_APPID"] != "" {
		return ""
	}
	switch {
	case strings.HasPrefix(it.ExternalID, "wiiu:"):
		return "wiiu"
	case strings.HasPrefix(it.ExternalID, "switch:"):
		return "switch"
	case strings.HasPrefix(it.ExternalID, "switch2:"):
		return "switch2"
	case manifestTitleID.MatchString(it.ExternalID):
		if strings.HasPrefix(it.ExternalID, "0005") {
			return "wiiu"
		}
		return "switch"
	}
	switch strings.ToLower(filepath.Ext(it.LaunchParams["SHORTCUT_PATH"])) {
	case ".wua", ".wud", ".wux", ".rpx":
		return "wiiu"
	case ".nsp", ".xci", ".nup":
		return "switch"
	}
	return ""
}

func (p *Provider) Scan(input shortcuts.ScanInput) ([]shortcuts.Shortcut, error) {
	items, err := readLibrary(input.HostRootDir)
	if err != nil || items == nil {
		return nil, err
	}

	out := make([]shortcuts.Shortcut, 0, len(items))
	for _, it := range items {
		if it.ExternalID == "" || it.Name == "" {
			// Skip malformed entries rather than abort the whole import. The
			// container script may be in mid-write or have a buggy row.
			continue
		}

		if slug := input.Config.SharedLauncher; slug != "" {
			it.LaunchParams = shortcuts.SharedROMParams(slug, it.LaunchParams)
			if it.LaunchParams == nil {
				return nil, fmt.Errorf("invalid shared launch parameters for %q", it.Name)
			}
			it.IconURL = ""
		}
		out = append(out, it.shortcut())
	}

	return selectSwitch(out, input.Titles), nil
}

var legacyMedia = regexp.MustCompile(`(?i)screenscraper\.fr|/mediajeu\.php|(?:dev|ss)password=`)

func (it item) shortcut() shortcuts.Shortcut {
	var icons []shortcuts.IconURL
	platform := it.Metadata["platform"]
	nintendo := platform == "wiiu" || platform == "switch" || platform == "switch2"
	if it.IconURL != "" && !legacyMedia.MatchString(it.IconURL) && !(nintendo && strings.HasPrefix(it.IconURL, "/api/covers/")) {
		icons = []shortcuts.IconURL{{Region: "wor", URL: it.IconURL}}
	}
	return shortcuts.Shortcut{
		ExternalID:   it.ExternalID,
		Name:         it.Name,
		IconURLs:     icons,
		LaunchParams: it.LaunchParams,
		Metadata:     it.Metadata,
		Hashes: shortcuts.Hashes{
			CRC32: it.Metadata["crc32"],
			MD5:   it.Metadata["md5"],
			SHA1:  it.Metadata["sha1"],
		},
	}
}

var _ shortcuts.Provider = (*Provider)(nil)
