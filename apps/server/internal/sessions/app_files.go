package sessions

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
)

type AppFile struct {
	catalog.AppFile
	Root     string
	Shared   bool
	External bool
	UID, GID int
}

// AppFiles resolves catalog-declared destinations against the same mounts as the container.
func (m *Manager) AppFiles(appID string, user *core.Record) ([]AppFile, error) {
	app, err := m.LoadApp(appID)
	if err != nil {
		return nil, err
	}
	if app.GetString("catalogSource") == "" {
		return []AppFile{}, nil
	}
	base, spec, err := m.catalogSpecs(app)
	if err != nil {
		return nil, err
	}
	return m.resolveAppFiles(base, spec, user)
}

func (m *Manager) resolveAppFiles(base, spec *catalog.Spec, user *core.Record) ([]AppFile, error) {
	files := make([]AppFile, 0, len(base.Files))
	uid, gid := perUserOwner()
	admin := user.GetString("role") == "admin"
	for _, f := range base.Files {
		declared := base.Volumes[slices.IndexFunc(base.Volumes, func(v catalog.Volume) bool { return v.ID == f.Volume })]
		shared := declared.Scope == "shared"
		if shared && !admin {
			continue
		}
		var root string
		if f.SingleFile {
			v := spec.Volumes[slices.IndexFunc(spec.Volumes, func(v catalog.Volume) bool { return v.ID == f.Volume })]
			if !shared || v.Scope != "shared" || v.Mode != "ro" || v.IsGrouped() || v.ContainerPath != declared.ContainerPath {
				return nil, fmt.Errorf("invalid shared file volume %q", v.ID)
			}
			root = filepath.Clean(v.HostPath)
		} else {
			v, mount, suffix, err := findMount(spec, filepath.Join(declared.ContainerPath, f.Path))
			if err != nil || v.ID != declared.ID || v.Scope != declared.Scope || v.IsGrouped() || suffix != f.Path {
				return nil, fmt.Errorf("file %q is outside its declared volume", f.ID)
			}
			root = m.resolveHostMount(v, mount, "", user)
		}
		external := false
		if shared {
			external = root != declared.HostPath || !strings.HasPrefix(root, filepath.Join(m.cfg.DataRoot, "shared")+"/")
		} else if !strings.HasPrefix(root, filepath.Join(m.cfg.DataRoot, "users", user.Id)+"/") {
			return nil, fmt.Errorf("file %q is outside the profile", f.ID)
		}
		files = append(files, AppFile{AppFile: f, Root: root, Shared: shared, External: external, UID: uid, GID: gid})
	}
	return files, nil
}

func hasFileBinds(spec *catalog.Spec, volume string) bool {
	return slices.ContainsFunc(spec.Files, func(f catalog.AppFile) bool { return f.Volume == volume && f.SingleFile })
}

func (m *Manager) overlayPresent(v catalog.Volume, f catalog.AppFile) bool {
	source := AppFile{AppFile: f, Root: v.HostPath, Shared: true, External: true}
	dir, err := source.OpenFolder(m.cfg.DataRoot, m.cfg.FolderRoots(), false)
	if err != nil {
		return false
	}
	defer dir.Close()
	info, err := source.Info(dir)
	return err == nil && info != nil && info.Size() > 0
}

func (m *Manager) fileBind(spec *catalog.Spec, v catalog.Volume, f catalog.AppFile, user *core.Record, uid, gid int) (string, error) {
	if !f.SingleFile || f.Volume != v.ID || v.Scope != "shared" || v.Mode != "ro" || v.IsGrouped() {
		return "", fmt.Errorf("invalid shared file volume %q", v.ID)
	}
	target := filepath.Join(v.ContainerPath, f.Path)
	profile, mount, suffix, err := findMount(spec, target)
	if err != nil || profile.Scope != "perUser" || profile.IsGrouped() || suffix == "" {
		return "", fmt.Errorf("file %q has no matching profile destination", f.ID)
	}
	root := m.resolveHostMount(profile, mount, "", user)
	if !strings.HasPrefix(root, filepath.Join(m.cfg.DataRoot, "users", user.Id)+"/") {
		return "", fmt.Errorf("file %q is outside the profile", f.ID)
	}

	// Docker would otherwise create root-owned directories inside a new profile.
	dest := AppFile{AppFile: catalog.AppFile{Path: suffix}, Root: root, UID: uid, GID: gid}
	dir, err := dest.OpenFolder(m.cfg.DataRoot, nil, true)
	if err != nil {
		return "", err
	}
	defer dir.Close()
	if _, err := dest.Info(dir); err != nil {
		return "", err
	}

	source := filepath.Join(v.HostPath, f.Path)
	if !m.overlayPresent(v, f) {
		// A missing bind would expose an old profile file through its parent mount.
		source = filepath.Join(m.cfg.DataRoot, ".wisp-empty-file")
		if err := ensureEmptyFile(source); err != nil {
			return "", err
		}
	}
	return m.hostSidePath(source) + ":" + target + ":ro", nil
}

func ensureEmptyFile(name string) error {
	file, err := os.OpenFile(name, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o444)
	if err == nil {
		return file.Close()
	}
	if !errors.Is(err, fs.ErrExist) {
		return err
	}
	info, err := os.Lstat(name)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() || info.Size() != 0 {
		return fmt.Errorf("expected empty regular file at %q", name)
	}
	return nil
}

func (f AppFile) Info(dir *os.Root) (fs.FileInfo, error) {
	info, err := dir.Lstat(filepath.Base(f.Path))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err == nil && !info.Mode().IsRegular() {
		return nil, fs.ErrPermission
	}
	return info, err
}

func (f AppFile) OpenFolder(dataRoot string, roots []string, create bool) (*os.Root, error) {
	dest := filepath.Join(f.Root, filepath.Dir(f.Path))
	base := dataRoot
	if f.External {
		if create || strings.ContainsAny(dest, ":\x00") || strings.HasPrefix(dest+"/", filepath.Join(dataRoot, "users")+"/") {
			return nil, fs.ErrPermission
		}
		base = ""
		for _, root := range roots {
			if rel, err := filepath.Rel(root, dest); err == nil && filepath.IsLocal(rel) {
				base = root
				break
			}
		}
		if base == "" {
			return nil, fs.ErrPermission
		}
		if base == filepath.Join(dataRoot, "shared") {
			base = dataRoot
		}
	} else if create {
		if err := os.MkdirAll(base, 0o755); err != nil {
			return nil, err
		}
	}
	rel, err := filepath.Rel(base, dest)
	if err != nil || !filepath.IsLocal(rel) {
		return nil, fs.ErrPermission
	}
	dir, err := os.OpenRoot(base)
	if err != nil || rel == "." {
		return dir, err
	}
	// Each level is a separate boundary: a link inside a profile must not reach another profile.
	for part := range strings.SplitSeq(rel, "/") {
		next, err := openChild(dir, part, create, f.UID, f.GID)
		dir.Close()
		if err != nil {
			return nil, err
		}
		dir = next
	}
	return dir, nil
}

func openChild(parent *os.Root, name string, create bool, uid, gid int) (*os.Root, error) {
	info, err := parent.Lstat(name)
	if create && errors.Is(err, fs.ErrNotExist) {
		err = parent.Mkdir(name, 0o755)
		if err == nil {
			err = parent.Lchown(name, uid, gid)
		}
		if err != nil && !errors.Is(err, fs.ErrExist) {
			return nil, err
		}
		info, err = parent.Lstat(name)
	}
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, fs.ErrPermission
	}
	return parent.OpenRoot(name)
}
