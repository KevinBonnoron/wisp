package catalog

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
)

var (
	slugRe     = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{1,62}$`)
	entryRe    = regexp.MustCompile(`^(?:[a-z0-9][a-z0-9-]*/)*[a-z0-9][a-z0-9-]{1,62}$`)
	localeRe   = regexp.MustCompile(`^[a-z]{2}(-[A-Z]{2})?$`)
	versionRe  = regexp.MustCompile(`^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$`)
	categoryRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,31}$`)
	idRe       = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)
	fileExtRe  = regexp.MustCompile(`\.[a-zA-Z0-9]+$`)
)

var supportedLocales = []string{"en", "fr"}

var errNotFound = errors.New("not found")

// readJSON decodes a file of a catalog, named relative to its manifest.json.
// Missing files return errNotFound.
type readJSON func(ctx context.Context, name string, out any) error

func httpReader(hc *http.Client, base string) readJSON {
	return func(ctx context.Context, name string, out any) error {
		return fetchJSON(ctx, hc, base+"/"+name, out)
	}
}

func fsReader(fsys fs.FS) readJSON {
	return func(_ context.Context, name string, out any) error {
		raw, err := fs.ReadFile(fsys, name)
		if errors.Is(err, fs.ErrNotExist) {
			return errNotFound
		}

		if err != nil {
			return err
		}

		return decodeJSON(bytes.NewReader(raw), out)
	}
}

func decodeJSON(r io.Reader, out any) error {
	dec := json.NewDecoder(r)
	dec.DisallowUnknownFields()
	if err := dec.Decode(out); err != nil {
		return err
	}
	if _, err := dec.Token(); err != io.EOF {
		return errors.New("unexpected data after JSON document")
	}
	return nil
}

func fetchJSON(ctx context.Context, hc *http.Client, url string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}

	resp, err := hc.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return errNotFound
	}

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("GET %s: status %d", url, resp.StatusCode)
	}

	return decodeJSON(resp.Body, out)
}

// fetchManifest reads manifest.json and validates the schemaVersion. It is the
// source of truth for both the app list (consumed by fetchSource) and the
// source-level metadata exposed to the admin UI.
func fetchManifest(ctx context.Context, read readJSON) (*manifest, error) {
	var man manifest
	if err := read(ctx, "manifest.json", &man); err != nil {
		return nil, fmt.Errorf("fetch manifest: %w", err)
	}

	if man.SchemaVersion != schemaVersion {
		return nil, fmt.Errorf("unsupported manifest schemaVersion %d", man.SchemaVersion)
	}
	if man.Name == "" || len(man.Apps) == 0 {
		return nil, errors.New("missing catalog name or apps")
	}
	if man.DefaultLocale == "" {
		man.DefaultLocale = "en"
	} else if !localeRe.MatchString(man.DefaultLocale) {
		return nil, fmt.Errorf("invalid default locale %q", man.DefaultLocale)
	}

	return &man, nil
}

func (m *Manager) fetchSource(ctx context.Context, src origin) ([]Entry, error) {
	man, err := fetchManifest(ctx, src.read)
	if err != nil {
		return nil, err
	}

	locales := supportedLocales
	if !slices.Contains(locales, man.DefaultLocale) {
		locales = append(slices.Clip(locales), man.DefaultLocale)
	}

	out := make([]Entry, 0, len(man.Apps))
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, entryPath := range man.Apps {
		if !entryRe.MatchString(entryPath) {
			continue
		}

		wg.Go(func() {
			entry, err := m.fetchEntry(ctx, src, entryPath, man.DefaultLocale, locales)
			if err != nil {
				m.logger.Warn("catalog entry fetch failed", "source", src.url, "entry", entryPath, "err", err)
				return
			}

			mu.Lock()
			out = append(out, *entry)
			mu.Unlock()
		})
	}
	wg.Wait()

	return out, nil
}

func (m *Manager) fetchEntry(ctx context.Context, src origin, entryPath, defaultLocale string, locales []string) (*Entry, error) {
	var app appManifest
	if err := src.read(ctx, entryPath+"/app.json", &app); err != nil {
		return nil, err
	}
	spec, err := app.normalize(path.Base(entryPath), defaultLocale, m.dataRoot)
	if err != nil {
		return nil, err
	}
	spec.Translations = m.fetchTranslations(ctx, src.read, entryPath, locales)

	return &Entry{
		Slug:          spec.Slug,
		CatalogSource: src.url,
		CatalogPath:   entryPath,
		IconURL:       fmt.Sprintf("%s/%s/%s", src.files, entryPath, spec.Icon),
		Spec:          spec,
	}, nil
}

func (m *Manager) fetchTranslations(ctx context.Context, read readJSON, entryPath string, locales []string) map[string]Translation {
	out := make(map[string]Translation, len(locales))
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, loc := range locales {
		wg.Go(func() {
			var bundle Translation
			if err := read(ctx, entryPath+"/i18n/"+loc+".json", &bundle); err != nil {
				if !errors.Is(err, errNotFound) {
					m.logger.Warn("catalog translation unavailable", "entry", entryPath, "locale", loc, "err", err)
				}
				return
			}
			mu.Lock()
			out[loc] = bundle
			mu.Unlock()
		})
	}
	wg.Wait()
	return out
}

func validateSpec(s *Spec, expectedSlug string) error {
	if s.SchemaVersion != schemaVersion {
		return fmt.Errorf("unsupported schemaVersion %d", s.SchemaVersion)
	}

	if s.Slug != expectedSlug {
		return fmt.Errorf("slug mismatch: %q vs dir %q", s.Slug, expectedSlug)
	}

	if !slugRe.MatchString(s.Slug) {
		return errors.New("invalid slug")
	}

	if !versionRe.MatchString(s.Version) {
		return fmt.Errorf("invalid version %q", s.Version)
	}

	if s.Name == "" {
		return errors.New("missing required field")
	}

	if s.Category != "" && !categoryRe.MatchString(s.Category) {
		return fmt.Errorf("invalid category %q", s.Category)
	}

	if s.Container.Image == "" {
		return errors.New("missing container.image")
	}

	if !relativePath(s.Icon) {
		return errors.New("invalid icon path")
	}

	for i, v := range s.Volumes {
		if err := validateVolume(&v); err != nil {
			return err
		}
		if slices.ContainsFunc(s.Volumes[:i], func(other Volume) bool { return other.ID == v.ID }) {
			return fmt.Errorf("duplicate volume %q", v.ID)
		}
	}

	for i, file := range s.Files {
		if !idRe.MatchString(file.ID) || !relativePath(file.Path) ||
			!fileExtRe.MatchString(file.Path) || file.MaxBytes < 1 || file.MaxBytes > 16<<20 {
			return fmt.Errorf("invalid file %q", file.ID)
		}
		if slices.ContainsFunc(s.Files[:i], func(f AppFile) bool {
			return f.ID == file.ID || (f.Volume == file.Volume && f.Path == file.Path)
		}) {
			return fmt.Errorf("duplicate file %q", file.ID)
		}
		idx := slices.IndexFunc(s.Volumes, func(v Volume) bool { return v.ID == file.Volume && !v.IsGrouped() })
		if idx < 0 {
			return fmt.Errorf("unknown or grouped file volume %q", file.Volume)
		}
		if file.SingleFile {
			if err := validateSingleFile(s, s.Volumes[idx], file); err != nil {
				return err
			}
		}
	}

	return nil
}

func validateSingleFile(s *Spec, source Volume, file AppFile) error {
	if source.Scope != "shared" || source.Mode != "ro" || !path.IsAbs(source.HostPath) ||
		strings.ContainsAny(source.HostPath, ":\x00") || strings.ContainsAny(source.ContainerPath, ":\x00") ||
		slices.ContainsFunc(s.Files, func(other AppFile) bool { return other.Volume == source.ID && !other.SingleFile }) {
		return fmt.Errorf("file %q needs a dedicated read-only shared volume", file.ID)
	}

	target := path.Join(source.ContainerPath, file.Path)
	profile := false
	for _, v := range s.Volumes {
		if v.ID == source.ID {
			continue
		}
		single := false
		for _, other := range s.Files {
			if other.Volume != v.ID {
				continue
			}
			if path.Join(v.ContainerPath, other.Path) == target {
				return fmt.Errorf("duplicate file destination %q", target)
			}
			single = single || other.SingleFile
		}
		if single {
			continue
		}
		for _, mount := range v.Expand() {
			root := path.Clean(mount.ContainerPath)
			if root == target || strings.HasPrefix(root, target+"/") {
				return fmt.Errorf("file %q conflicts with volume %q", file.ID, v.ID)
			}
			if strings.HasPrefix(target, root+"/") {
				if v.Scope != "perUser" || v.IsGrouped() {
					return fmt.Errorf("file %q conflicts with volume %q", file.ID, v.ID)
				}
				profile = true
			}
		}
	}
	if !profile {
		return fmt.Errorf("file %q must be inside a per-user volume", file.ID)
	}
	return nil
}

func validateVolume(v *Volume) error {
	if v.ID == "" || v.HostPath == "" {
		return errors.New("invalid volume")
	}

	if v.Scope != "shared" && v.Scope != "perUser" {
		return errors.New("invalid volume scope")
	}

	if !path.IsAbs(v.ContainerPath) || path.Clean(v.ContainerPath) != v.ContainerPath || strings.ContainsAny(v.ContainerPath, "\\:\x00") {
		return errors.New("invalid container path")
	}

	if v.IsGrouped() {
		if v.Mode != "" {
			return errors.New("grouped volume must not carry a top-level mode")
		}

		for _, m := range v.Mounts {
			if !relativePath(m.Name) || strings.Contains(m.Name, "/") {
				return errors.New("invalid grouped mount name")
			}

			if m.Mode != "ro" && m.Mode != "rw" {
				return errors.New("invalid grouped mount mode")
			}
		}

		return nil
	}

	if v.Mode != "ro" && v.Mode != "rw" {
		return errors.New("invalid mode")
	}

	return nil
}
