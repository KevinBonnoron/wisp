package mods

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
)

const (
	metaFile    = ".wisp-mod.json"
	parkedRoot  = ".wisp/mods"
	tmpDir      = ".wisp/tmp"
	archiveFile = "archive"

	maxNameRunes = 80
)

// origin is where a mod was downloaded from. It is empty for an imported archive.
type origin struct {
	ModID        int    `json:"modId,omitzero"`
	FileID       int    `json:"fileId,omitzero"`
	URL          string `json:"url,omitempty"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
}

type meta struct {
	origin
	Name    string `json:"name"`
	TitleID string `json:"titleId"`
}

// Mod is an installed mod. ID is the name of its folder.
type Mod struct {
	origin
	ID      string `json:"id"`
	Name    string `json:"name"`
	Enabled bool   `json:"enabled"`
	loadID  string
}

// store keeps the mods of one game in a folder of its app: enabled ones where the game
// loads them, the others parked aside. The folders are the only record of what is
// installed. Every access goes through root, since the app can write symlinks in there.
type store struct {
	root     *os.Root
	uid, gid int
	layout   layout
	titleID  string
	target   string
}

func (s *store) folder(enabled bool, loadID string) string {
	if !enabled {
		return path.Join(parkedRoot, loadID)
	}
	if loadID != s.titleID {
		return path.Join(path.Dir(s.target), loadID)
	}
	return s.target
}

// Switch reserves the second half of a title's 0x2000-ID block for add-on content.
func (s *store) dlcPrefix() string {
	if len(s.titleID) != 16 || path.Base(s.target) != s.titleID {
		return ""
	}
	if !strings.HasPrefix(s.titleID, "01") && !strings.HasPrefix(s.titleID, "04") {
		return ""
	}
	base, err := strconv.ParseUint(s.titleID, 16, 64)
	if err != nil || base&0x1fff != 0 {
		return ""
	}
	return fmt.Sprintf("%013X", (base+0x1000)>>12)
}

func isDLC(id, prefix string) bool {
	return strings.HasPrefix(id, prefix) && !strings.HasSuffix(id, "000") && titleIDPattern.MatchString(id)
}

func (s *store) archiveLoadID(dir, prefix string) string {
	for part := range strings.SplitSeq(dir, "/") {
		if len(part) != 16 {
			continue
		}
		if id := strings.ToUpper(part); isDLC(id, prefix) {
			return id
		}
	}
	return s.titleID
}

func (s *store) loadIDs(enabled bool, prefix string) ([]string, error) {
	ids := []string{s.titleID}
	if prefix == "" {
		return ids, nil
	}
	parent := path.Dir(s.folder(enabled, s.titleID))
	entries, err := fs.ReadDir(s.root.FS(), parent)
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return nil, err
	}
	for _, e := range entries {
		if e.IsDir() && isDLC(e.Name(), prefix) {
			ids = append(ids, e.Name())
		}
	}
	return ids, nil
}

func (s *store) list() ([]Mod, error) {
	mods := []Mod{}
	prefix := s.dlcPrefix()
	for _, enabled := range []bool{true, false} {
		ids, err := s.loadIDs(enabled, prefix)
		if err != nil {
			return nil, err
		}
		for _, id := range ids {
			dir := s.folder(enabled, id)
			entries, err := fs.ReadDir(s.root.FS(), dir)
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return nil, err
			}

			for _, e := range entries {
				data, err := s.root.ReadFile(path.Join(dir, e.Name(), metaFile))
				if err != nil {
					continue
				}

				var m meta
				// Cemu keeps the packs of every game in one folder.
				if json.Unmarshal(data, &m) != nil || m.TitleID != s.titleID {
					continue
				}

				mods = append(mods, Mod{origin: m.origin, ID: e.Name(), Name: m.Name, Enabled: enabled, loadID: id})
			}
		}
	}

	sort.Slice(mods, func(i, j int) bool {
		return strings.ToLower(mods[i].Name) < strings.ToLower(mods[j].Name)
	})
	return mods, nil
}

func (s *store) find(id string) (Mod, error) {
	mods, err := s.list()
	if err != nil {
		return Mod{}, err
	}

	for _, mod := range mods {
		if mod.ID == id {
			return mod, nil
		}
	}

	return Mod{}, ErrModNotFound
}

func (s *store) setEnabled(id string, enabled bool) error {
	mod, err := s.find(id)
	if err != nil || mod.Enabled == enabled {
		return err
	}

	dest := s.folder(enabled, mod.loadID)
	if err := s.mkdir(dest); err != nil {
		return err
	}

	return s.root.Rename(path.Join(s.folder(mod.Enabled, mod.loadID), id), path.Join(dest, id))
}

func (s *store) remove(id string) error {
	mod, err := s.find(id)
	if err != nil {
		return err
	}

	return s.root.RemoveAll(path.Join(s.folder(mod.Enabled, mod.loadID), id))
}

// install unpacks the archive of a work folder, in place of what the same download
// installed before. A single mod is turned on; variants stay off, since they usually
// replace the same files.
func (s *store) install(ctx context.Context, work, name string, from origin) error {
	unpacked := path.Join(work, "unpacked")
	if err := extract(ctx, s.root, path.Join(work, archiveFile), unpacked); err != nil {
		return err
	}

	dirs, err := findMods(s.root, unpacked, s.layout)
	if err != nil {
		return err
	}
	if len(dirs) == 0 {
		return ErrUnusableArchive
	}

	enabled := len(dirs) == 1
	names := []string{name}
	if !enabled {
		names = variantNames(dirs)
		for i, variant := range names {
			names[i] = name + " - " + variant
		}
	}

	var loadIDs []string
	var used map[string]bool
	if prefix := s.dlcPrefix(); prefix != "" {
		loadIDs = make([]string, len(dirs))
		used = make(map[string]bool)
		for i, dir := range dirs {
			id := s.archiveLoadID(dir, prefix)
			loadIDs[i] = id
			if i == 0 || id != loadIDs[i-1] {
				if err := s.mkdir(s.folder(enabled, id)); err != nil {
					return err
				}
			}
		}
	} else if err := s.mkdir(s.folder(enabled, s.titleID)); err != nil {
		return err
	}
	if enabled && strings.HasPrefix(s.titleID, "cemu-") {
		if err := s.mkdir(s.folder(false, s.titleID)); err != nil {
			return err
		}
	}

	installed, err := s.list()
	if err != nil {
		return err
	}
	for _, mod := range installed {
		if from.FileID == 0 || mod.FileID != from.FileID {
			if used != nil {
				used[mod.ID] = true
			}
			continue
		}
		if err := s.root.RemoveAll(path.Join(s.folder(mod.Enabled, mod.loadID), mod.ID)); err != nil {
			return err
		}
	}

	for i, dir := range dirs {
		loadID := s.titleID
		if loadIDs != nil {
			loadID = loadIDs[i]
		}
		dest := s.folder(enabled, loadID)
		if s.layout.finish != nil {
			if err := s.layout.finish(s.root, dir); err != nil {
				return err
			}
		}

		data, err := json.Marshal(meta{origin: from, Name: names[i], TitleID: s.titleID})
		if err != nil {
			return err
		}
		if err := s.root.WriteFile(path.Join(dir, metaFile), data, 0o644); err != nil {
			return err
		}
		if err := s.chown(dir); err != nil {
			return err
		}
		folder := names[i]
		if s.layout.keepName && dir != unpacked {
			folder = path.Base(dir)
		}
		folder = s.freeFolder(folder, loadID, used)
		if err := s.root.Rename(dir, path.Join(dest, folder)); err != nil {
			return err
		}
		if used != nil {
			used[folder] = true
		}
	}

	return nil
}

var notPlain = regexp.MustCompile(`[^a-z0-9]+`)

// freeFolder turns a mod's name into a folder name used neither by an enabled mod nor a
// parked one, so that toggling never lands on another.
func (s *store) freeFolder(name, loadID string, used map[string]bool) string {
	clean := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`/\:*?"<>|`, r) {
			return ' '
		}

		return r
	}, name)
	clean = strings.Join(strings.Fields(clean), " ")
	if runes := []rune(clean); len(runes) > maxNameRunes {
		// Keeps the end too: that is where variants differ.
		clean = string(runes[:maxNameRunes/2]) + "…" + string(runes[len(runes)-maxNameRunes/2:])
	}
	clean = strings.Trim(clean, " .")
	suffix := " (%d)"
	if s.layout.plainName {
		clean = strings.Trim(notPlain.ReplaceAllString(strings.ToLower(clean), "_"), "_")
		suffix = "_%d"
	}
	if clean == "" {
		clean = "mod"
	}

	folder := clean
	for n := 2; used[folder] || s.exists(folder, loadID); n++ {
		folder = clean + fmt.Sprintf(suffix, n)
	}

	return folder
}

func (s *store) exists(folder, loadID string) bool {
	for _, enabled := range []bool{true, false} {
		if _, err := s.root.Lstat(path.Join(s.folder(enabled, loadID), folder)); err == nil {
			return true
		}
	}

	return false
}

// mkdir creates a folder and its parents for the user the app runs as.
func (s *store) mkdir(dir string) error {
	parts := strings.Split(dir, "/")
	for i := range parts {
		p := path.Join(parts[:i+1]...)
		err := s.root.Mkdir(p, 0o755)
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			return err
		}
		if err := s.root.Lchown(p, s.uid, s.gid); err != nil {
			return err
		}
	}

	return nil
}

func (s *store) chown(dir string) error {
	return fs.WalkDir(s.root.FS(), dir, func(p string, _ fs.DirEntry, err error) error {
		if err != nil {
			return err
		}

		return s.root.Lchown(p, s.uid, s.gid)
	})
}
