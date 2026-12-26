package shortcuts

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/nintendo"
)

// ArtworkResolver enriches a shortcut with cover artwork URLs. The shortcuts
// package owns the call-site and ordering; the actual lookup (screenscraper,
// libretro thumbnails, …) lives in a separate package so it stays optional
// and easy to stub out in tests.
type ArtworkResolver interface {
	// Resolve looks up a single ROM's artwork. The implementation is
	// expected to rate-limit itself.
	Resolve(ctx context.Context, q ArtworkQuery) ([]IconURL, error)
}

// ArtworkQuery is the resolver input. RomName is derived from the launcher's
// SHORTCUT_PATH when available, since the screenscraper match score improves
// when filename hints are present.
type ArtworkQuery struct {
	Product string
	Name    string
	Hashes  Hashes
	RomName string
	System  string
	Covers  []IconURL
}

const (
	collectionShortcuts = "app_shortcuts"

	// Debounce window: Steam fires hundreds of events during a game install.
	// 2s is long enough to coalesce a full install/uninstall transaction but
	// short enough that the UI feels reactive when the user is watching.
	debounceWindow = 2 * time.Second
)

type Manager struct {
	pb       core.App
	registry *Registry
	logger   *slog.Logger
	artwork  ArtworkResolver
	titles   *nintendo.Catalog

	mu           sync.Mutex
	watchers     map[string]*watcher
	sharedScanMu sync.Mutex

	enrichMu sync.Mutex
	pending  map[string]struct{}
	wake     chan struct{}
}

// WatchKey identifies one user's running launcher.
type WatchKey struct {
	UserID string
	AppID  string
}

func (k WatchKey) String() string { return k.UserID + ":" + k.AppID }

type watcher struct {
	key       WatchKey
	provider  Provider
	cfg       ProviderConfig
	rootDir   string
	fsw       *fsnotify.Watcher
	cancel    context.CancelFunc
	debouncer *time.Timer
	logger    *slog.Logger
}

func NewManager(pb core.App, registry *Registry, logger *slog.Logger, artwork ArtworkResolver) *Manager {
	if logger == nil {
		logger = slog.Default()
	}

	return &Manager{
		pb:       pb,
		registry: registry,
		logger:   logger,
		artwork:  artwork,
		titles:   nintendo.NewCatalog(filepath.Join(pb.DataDir(), "titles")),
		watchers: make(map[string]*watcher),
		pending:  make(map[string]struct{}),
		wake:     make(chan struct{}, 1),
	}
}

// Scan imports an existing library without starting a session or watching files.
func (m *Manager) Scan(key WatchKey, hostRootDir string, cfg ProviderConfig) error {
	provider, ok := m.registry.Get(cfg.Type)
	if !ok {
		return fmt.Errorf("unknown shortcut provider %q", cfg.Type)
	}

	return m.reconcile(&watcher{
		key:      key,
		provider: provider,
		cfg:      cfg,
		rootDir:  hostRootDir,
		logger:   m.logger.With("scope", key.String(), "source", cfg.Type),
	})
}

// Start (re)launches a watcher for the given scope and runs an initial scan.
// Idempotent: calling Start while a watcher already exists tears the old one
// down first. Returns nil quickly even when the initial scan fails — the
// watcher will retry on the next filesystem event.
func (m *Manager) Start(key WatchKey, source, hostRootDir string, cfg ProviderConfig) error {
	provider, ok := m.registry.Get(source)
	if !ok {
		return fmt.Errorf("unknown shortcut provider %q", source)
	}

	logger := m.logger.With("scope", key.String(), "source", source)
	logger.Info("shortcut watcher starting", "rootDir", hostRootDir, "containerPath", cfg.ContainerPath)

	fsw, err := fsnotify.NewWatcher()
	if err != nil {
		return fmt.Errorf("fsnotify watcher: %w", err)
	}

	for _, p := range provider.WatchPaths(hostRootDir, cfg) {
		if err := fsw.Add(p); err != nil {
			// Path might not exist yet (e.g. user just installed the launcher
			// and hasn't logged in). Watch goes through the parent dir below.
			logger.Warn("watch path not added", "path", p, "err", err)
		}
	}

	ctx, cancel := context.WithCancel(context.Background())
	w := &watcher{
		key:      key,
		provider: provider,
		cfg:      cfg,
		rootDir:  hostRootDir,
		fsw:      fsw,
		cancel:   cancel,
		logger:   logger,
	}

	m.mu.Lock()
	m.stopLocked(key)
	m.watchers[key.String()] = w
	m.mu.Unlock()

	// Initial scan — synchronous so the caller sees a populated library
	// immediately if the user has games installed from a previous session.
	if err := m.reconcile(w); err != nil {
		logger.Warn("initial scan failed", "err", err)
	}

	go m.run(ctx, w)
	return nil
}

// Stop terminates the watcher and runs one final scan. The final scan matters
// most for the cold-start scenario: user installs games then closes the
// launcher, no further filesystem events will come, but the catch-up scan
// captures the new state right before the watcher dies.
func (m *Manager) Stop(key WatchKey) {
	m.mu.Lock()
	w := m.watchers[key.String()]
	m.mu.Unlock()
	if w == nil {
		return
	}

	if err := m.reconcile(w); err != nil {
		w.logger.Warn("final scan failed", "err", err)
	}

	m.mu.Lock()
	m.stopLocked(key)
	m.mu.Unlock()
}

func (m *Manager) stopLocked(key WatchKey) {
	w := m.watchers[key.String()]
	if w == nil {
		return
	}

	w.cancel()
	_ = w.fsw.Close()
	if w.debouncer != nil {
		w.debouncer.Stop()
	}

	delete(m.watchers, key.String())
}

// StopAll terminates every active watcher without final scans. Used at
// shutdown — the OS is going away, no point hitting the DB.
func (m *Manager) StopAll() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for k := range m.watchers {
		w := m.watchers[k]
		w.cancel()
		_ = w.fsw.Close()
		if w.debouncer != nil {
			w.debouncer.Stop()
		}
	}

	m.watchers = make(map[string]*watcher)
}

func (m *Manager) run(ctx context.Context, w *watcher) {
	trigger := func() {
		w.logger.Debug("debounce fired, reconciling")
		if err := m.reconcile(w); err != nil {
			w.logger.Warn("reconcile failed", "err", err)
		}
	}

	for {
		select {
		case <-ctx.Done():
			return
		case ev, ok := <-w.fsw.Events:
			if !ok {
				return
			}

			// Coarse filter: only re-scan on events that could change the
			// metadata file set. We could be smarter but it doesn't matter
			// — the scan itself is cheap.
			if ev.Op&(fsnotify.Create|fsnotify.Write|fsnotify.Remove|fsnotify.Rename) == 0 {
				continue
			}

			if w.debouncer == nil {
				w.debouncer = time.AfterFunc(debounceWindow, trigger)
			} else {
				w.debouncer.Reset(debounceWindow)
			}
		case err, ok := <-w.fsw.Errors:
			if !ok {
				return
			}

			w.logger.Warn("fsnotify error", "err", err)
		}
	}
}

// reconcile runs one scan and diffs against the rows currently in
// app_shortcuts for this scope. New entries are inserted, updated entries
// touched, missing entries deleted. Each row mutation is independent so a
// single failure (unique violation, validation) doesn't poison the rest.
func (m *Manager) reconcile(w *watcher) error {
	owner := w.key.UserID
	if w.cfg.SharedLauncher != "" {
		// Different sessions can publish and observe the same inventory.
		m.sharedScanMu.Lock()
		defer m.sharedScanMu.Unlock()
		owner = ""
	}
	scanned, err := w.provider.Scan(ScanInput{HostRootDir: w.rootDir, Config: w.cfg, Titles: m.titles})
	if err != nil {
		return fmt.Errorf("scan: %w", err)
	}
	if scanned == nil {
		return nil
	}

	existing, err := m.pb.FindRecordsByFilter(
		collectionShortcuts,
		"user = {:user} && app = {:app}",
		"",
		0,
		0,
		map[string]any{"user": owner, "app": w.key.AppID},
	)
	if err != nil {
		return fmt.Errorf("load existing: %w", err)
	}

	byExternalID := make(map[string]*core.Record, len(existing))
	var byPath map[string]*core.Record
	if w.cfg.SharedLauncher != "" {
		byPath = make(map[string]*core.Record, len(existing))
	}
	for _, rec := range existing {
		byExternalID[rec.GetString("externalId")] = rec
		if byPath != nil {
			var params struct {
				Path string `json:"SHORTCUT_PATH"`
			}
			if rec.UnmarshalJSONField("launchParams", &params) == nil && params.Path != "" {
				byPath[params.Path] = rec
			}
		}
	}

	col, err := m.pb.FindCollectionByNameOrId(collectionShortcuts)
	if err != nil {
		return fmt.Errorf("find collection: %w", err)
	}

	created, updated := 0, 0
	seen := make(map[string]struct{}, len(scanned))
	var merged map[string]*core.Record
	for _, s := range scanned {
		if saved := byPath[s.LaunchParams["SHORTCUT_PATH"]]; saved != nil {
			preserveROM(&s, saved)
		}
		seen[s.ExternalID] = struct{}{}
		paramsJSON, _ := json.Marshal(s.LaunchParams)
		rec := byExternalID[s.ExternalID]
		if rec == nil {
			for _, id := range s.PreviousIDs {
				if rec = byExternalID[id]; rec != nil {
					break
				}
			}
		}
		exists := rec != nil
		if !exists {
			rec = core.NewRecord(col)
			rec.Set("user", owner)
			rec.Set("app", w.key.AppID)
		}
		changed := rec.GetString("externalId") != s.ExternalID
		if changed {
			if exists {
				seen[rec.GetString("externalId")] = struct{}{}
			}
			rec.Set("externalId", s.ExternalID)
		}
		for _, id := range s.PreviousIDs {
			if old := byExternalID[id]; old != nil && old != rec {
				if merged == nil {
					merged = make(map[string]*core.Record)
				}
				merged[id] = rec
			}
		}

		metadataJSON, _ := json.Marshal(s.Metadata)
		rom := s.Hashes.HasAny() || s.Metadata["platform"] != ""
		var iconsJSON []byte
		if len(s.IconURLs) > 0 {
			if exists && rom {
				var saved []IconURL
				if rec.UnmarshalJSONField("iconUrls", &saved) == nil && len(saved) > 0 {
					s.IconURLs[0].BackdropURL = saved[0].BackdropURL
				}
			}
			iconsJSON, _ = json.Marshal(s.IconURLs)
		}
		if !changed && rec.GetString("name") == s.Name && rec.GetString("metadata") == string(metadataJSON) &&
			rec.GetString("launchParams") == string(paramsJSON) && (iconsJSON == nil || rec.GetString("iconUrls") == string(iconsJSON)) {
			continue
		}
		// The initial filename-only scan can miss before the ROM hashes arrive.
		if rom && rec.GetString("iconUrls") == "[]" {
			rec.Set("iconUrls", nil)
		}
		rec.Set("name", s.Name)
		rec.Set("metadata", string(metadataJSON))
		rec.Set("launchParams", string(paramsJSON))
		if iconsJSON != nil {
			rec.Set("iconUrls", string(iconsJSON))
		}

		if err := m.pb.Save(rec.IgnoreUnchangedFields(exists)); err != nil {
			// Don't abort — a single bad row shouldn't block the rest.
			for _, id := range s.PreviousIDs {
				seen[id] = struct{}{}
			}
			w.logger.Warn("save shortcut failed", "externalId", s.ExternalID, "err", err)
			continue
		}

		if exists {
			updated++
		} else {
			created++
		}

		if rom {
			m.queueArtwork(rec.Id)
		}
	}

	deleted := 0
	for extID, rec := range byExternalID {
		if _, kept := seen[extID]; kept {
			continue
		}

		var err error
		if winner := merged[extID]; winner != nil {
			err = m.pb.RunInTransaction(func(tx core.App) error {
				if err := mergePreferences(tx, rec.Id, winner.Id); err != nil {
					return err
				}
				return tx.Delete(rec)
			})
		} else {
			err = m.pb.Delete(rec)
		}
		if err != nil {
			w.logger.Warn("delete stale shortcut failed", "externalId", extID, "err", err)
			continue
		}

		deleted++
	}

	w.logger.Info("shortcut reconcile",
		"rootDir", w.rootDir,
		"scanned", len(scanned),
		"created", created,
		"updated", updated,
		"deleted", deleted,
	)
	return nil
}

func preserveROM(s *Shortcut, saved *core.Record) {
	id := saved.GetString("externalId")
	platform := s.Metadata["platform"]
	filename := filepath.Base(s.LaunchParams["SHORTCUT_PATH"])
	if s.ExternalID == platform+":"+filename {
		s.ExternalID = id
		if s.Name == strings.TrimSuffix(filename, filepath.Ext(filename)) {
			s.Name = saved.GetString("name")
		}
	} else if s.ExternalID != id && !slices.Contains(s.PreviousIDs, id) {
		s.PreviousIDs = append(s.PreviousIDs, id)
	}
	if !s.Hashes.HasAny() {
		var meta map[string]string
		if saved.UnmarshalJSONField("metadata", &meta) == nil && meta["platform"] == platform {
			for k, v := range meta {
				if _, exists := s.Metadata[k]; !exists {
					s.Metadata[k] = v
				}
			}
		}
	}
	if icons := saved.GetString("iconUrls"); icons != "" && icons != "[]" && icons != "null" {
		s.IconURLs = nil
	}
}

// romNameFromParams extracts the base filename from SHORTCUT_PATH (or any
// equivalent launcher param). Sending it to screenscraper sharpens fuzzy
// matches when several ROMs share a CRC (homebrew, hacks).
func romNameFromParams(params map[string]string) string {
	if params == nil {
		return ""
	}

	for _, key := range []string{"SHORTCUT_PATH", "ROM_PATH", "GAME_PATH"} {
		if v, ok := params[key]; ok && v != "" {
			return filepath.Base(v)
		}
	}

	return ""
}

// BuildHotLaunchCommand returns the argv to inject into an already-running
// container in order to start the shortcut described by params. Returns nil
// when the provider is unknown or the launcher doesn't support hot-launching.
func (m *Manager) BuildHotLaunchCommand(source string, params map[string]string) []string {
	p, ok := m.registry.Get(source)
	if !ok {
		return nil
	}

	return p.HotLaunchCommand(params)
}

// WatchPaths returns the directories the provider wants to watch. Used by the
// sessions manager to pre-create them with the right ownership before fsnotify
// attaches — providers that point at a path created lazily by the launcher
// (e.g. library-file) would otherwise lose every event up to first write.
func (m *Manager) WatchPaths(source, rootDir string, cfg ProviderConfig) []string {
	p, ok := m.registry.Get(source)
	if !ok {
		return nil
	}

	return p.WatchPaths(rootDir, cfg)
}

var ErrShortcutNotFound = errors.New("shortcut not found")

func (m *Manager) LoadShortcut(id, userID string) (*core.Record, error) {
	rec, err := m.pb.FindRecordById(collectionShortcuts, id)
	if err != nil {
		return nil, ErrShortcutNotFound
	}

	if owner := rec.GetString("user"); userID == "" || owner != "" && owner != userID {
		return nil, ErrShortcutNotFound
	}

	return rec, nil
}
