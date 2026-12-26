package catalog

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"github.com/pocketbase/pocketbase/core"

	official "github.com/KevinBonnoron/wisp/catalog"
	"github.com/KevinBonnoron/wisp/internal/config"
)

const (
	SourcesCollection = "catalog_sources"
	BuiltinSourceID   = "builtin"
	// BuiltinSourceURL identifies the official catalog in the apps installed from
	// it. It is never fetched: that catalog is embedded in the binary.
	BuiltinSourceURL  = "https://github.com/KevinBonnoron/wisp"
	BuiltinSourceName = "Wisp Official"
	// OfficialFilesPath is where the server exposes the embedded catalog's icons.
	OfficialFilesPath = "/api/catalog/official"
)

// origin is where the files of a source are read from: url identifies the
// source, files prefixes the icon URLs the browser loads.
type origin struct {
	url   string
	files string
	read  readJSON
}

func remoteOrigin(hc *http.Client, base string) origin {
	base = strings.TrimSuffix(base, "/")
	return origin{url: base, files: base, read: httpReader(hc, base)}
}

func (m *Manager) origin(src Source) origin {
	if src.ID == BuiltinSourceID {
		return origin{url: BuiltinSourceURL, files: OfficialFilesPath, read: fsReader(official.FS)}
	}

	return remoteOrigin(m.hc, src.URL)
}

func BuiltinSpec(slug string) (Spec, error) {
	if !slugRe.MatchString(slug) {
		return Spec{}, errNotFound
	}
	m := NewManager(nil, nil, config.Load().DataRoot)
	src := m.origin(Source{ID: BuiltinSourceID})
	ctx := context.Background()
	manifest, err := fetchManifest(ctx, src.read)
	if err != nil {
		return Spec{}, err
	}
	entry, err := m.fetchEntry(ctx, src, slug, manifest.DefaultLocale, supportedLocales)
	if err != nil {
		return Spec{}, err
	}
	return entry.Spec, nil
}

type Source struct {
	ID      string `json:"id"`
	URL     string `json:"url"`
	Name    string `json:"name"`
	Enabled bool   `json:"enabled"`
}

var (
	ErrInvalidURL    = errors.New("invalid source URL")
	ErrInvalidSource = errors.New("source does not expose a valid manifest")
)

// NormalizeURL accepts a github.com repo URL or a raw.githubusercontent base URL
// and returns the raw base used by the fetcher.
func NormalizeURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	raw = strings.TrimSuffix(raw, "/")
	if raw == "" {
		return "", ErrInvalidURL
	}

	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return "", ErrInvalidURL
	}

	if u.Host == "github.com" {
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		if len(parts) < 2 {
			return "", ErrInvalidURL
		}

		owner, repo := parts[0], parts[1]
		branch := "main"
		if len(parts) >= 4 && parts[2] == "tree" {
			branch = parts[3]
		}

		return fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/%s", owner, repo, branch), nil
	}

	return raw, nil
}

// ProbeSource requires at least one loadable application.
func (m *Manager) ProbeSource(ctx context.Context, base string) error {
	apps, err := m.fetchSource(ctx, remoteOrigin(m.hc, base))
	if err != nil {
		return fmt.Errorf("%w: %v", ErrInvalidSource, err)
	}

	if len(apps) == 0 {
		return fmt.Errorf("%w: manifest has zero valid apps", ErrInvalidSource)
	}

	return nil
}

func (m *Manager) allSources(app core.App) ([]Source, error) {
	out := []Source{{
		ID:      BuiltinSourceID,
		URL:     BuiltinSourceURL,
		Name:    BuiltinSourceName,
		Enabled: true,
	}}

	records, err := app.FindAllRecords(SourcesCollection)
	if err != nil {
		return nil, err
	}

	for _, rec := range records {
		out = append(out, Source{
			ID:      rec.Id,
			URL:     rec.GetString("url"),
			Name:    rec.GetString("name"),
			Enabled: rec.GetBool("enabled"),
		})
	}

	return out, nil
}
