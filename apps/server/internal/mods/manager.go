// Package mods installs and toggles game mods in the folders of the apps that run them.
package mods

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/sessions"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

// FeatureName is the key of the app spec's features that turns mods on.
const FeatureName = "mods"

const (
	sourceGameBanana = "gamebanana"
	installTimeout   = 2 * time.Hour
	stallTimeout     = 2 * time.Minute
)

var (
	ErrUnavailable     = errors.New("mods are not available for this game")
	ErrModNotFound     = errors.New("mod not found")
	ErrFileNotFound    = errors.New("mod file not found")
	ErrBusy            = errors.New("mod is already being installed")
	ErrSource          = errors.New("gamebanana request failed")
	ErrUnusableArchive = errors.New("archive holds no mod for this game")
)

type feature struct {
	Source     string `json:"source"`
	Layout     string `json:"layout"`
	TargetPath string `json:"targetPath"`
	LinkPath   string `json:"linkPath"`
}

// Install is a mod on its way, or one that failed.
type Install struct {
	ID             string `json:"id"`
	ModID          int    `json:"modId,omitzero"`
	FileID         int    `json:"fileId,omitzero"`
	Name           string `json:"name"`
	Stage          string `json:"stage"`
	Downloaded     int64  `json:"downloaded"`
	Total          int64  `json:"total"`
	BytesPerSecond int64  `json:"bytesPerSecond"`
	startedAt      time.Time
	lastByte       time.Time
	sampleAt       time.Time
	sampleBytes    int64
	// Error is a code the client translates: "unusable", "source" or "failed".
	Error string `json:"error,omitempty"`
}

// State is what is installed for a game, and what is on its way.
type State struct {
	// Searchable tells whether Wisp knows where to find mods for the game.
	Searchable bool      `json:"searchable"`
	Mods       []Mod     `json:"mods"`
	Installs   []Install `json:"installs"`
}

type Manager struct {
	pb       core.App
	sessions *sessions.Manager
	source   *gameBanana
	logger   *slog.Logger

	bepInExRelease string

	mu       sync.Mutex
	installs map[string][]*Install
	// queues has the installs of a game follow one another.
	queues map[string]*sync.Mutex
	// works counts the temporary folders in use in each folder of an app.
	works map[string]int
}

func NewManager(pb core.App, sm *sessions.Manager, logger *slog.Logger) *Manager {
	// GameBanana's file servers can take longer to answer than Go waits by default.
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.TLSHandshakeTimeout = stallTimeout

	return &Manager{
		pb:       pb,
		sessions: sm,
		source:   &gameBanana{api: gameBananaAPI, http: &http.Client{Transport: transport}, stall: stallTimeout, parallelAfter: time.Second},
		logger:   logger,

		bepInExRelease: bepInExRelease,

		installs: make(map[string][]*Install),
		queues:   make(map[string]*sync.Mutex),
		works:    make(map[string]int),
	}
}

type game struct {
	key          string
	gameBananaID int
	titleID      string
	cemuKey      string
	target       string
	layout       layout
	volume       sessions.Volume
	// loaderDir is where BepInEx goes when the mods need it.
	loaderDir string
	// steam is set for a Steam game, whose mods are linked into its folder.
	steam *steamLinks
}

// feature reads how an app takes mods. It fails with ErrUnavailable when it takes none.
func (m *Manager) feature(app *core.Record) (feature, error) {
	raw, err := m.sessions.Feature(app, FeatureName)
	if err != nil {
		return feature{}, err
	}
	if raw == nil {
		return feature{}, ErrUnavailable
	}

	var f feature
	if err := json.Unmarshal(raw, &f); err != nil {
		return feature{}, fmt.Errorf("parse mods feature: %w", err)
	}
	if _, ok := layouts[f.Layout]; !ok && f.Layout != steamLayout || f.Source != sourceGameBanana {
		return feature{}, ErrUnavailable
	}

	return f, nil
}

// Moddable lists the shortcuts of a user that can have mods.
func (m *Manager) Moddable(user *core.Record) ([]string, error) {
	shortcuts, err := m.pb.FindAllRecords("app_shortcuts", dbx.In("user", "", user.Id))
	if err != nil {
		return nil, err
	}

	ids := []string{}
	features := make(map[string]feature)
	for _, shortcut := range shortcuts {
		appID := shortcut.GetString("app")
		f, seen := features[appID]
		if !seen {
			app, err := m.pb.FindRecordById("apps", appID)
			if err != nil {
				return nil, err
			}

			// A catalog that is out of reach only takes the mods of its own apps away.
			f, _ = m.feature(app)
			features[appID] = f
		}

		if m.moddable(f, user, shortcut) {
			ids = append(ids, shortcut.Id)
		}
	}

	return ids, nil
}

func (m *Manager) moddable(f feature, user, shortcut *core.Record) bool {
	switch f.Layout {
	case "":
		return false
	case steamLayout:
		if _, known := steamGames[shortcut.GetString("externalId")]; !known {
			return false
		}

		_, err := m.game(user, shortcut)
		return err == nil
	}

	return modTitle(f, shortcut) != ""
}

var titleIDPattern = regexp.MustCompile(`^[0-9A-Fa-f]{16}$`)

func modTitle(f feature, shortcut *core.Record) string {
	externalID := shortcut.GetString("externalId")
	if titleIDPattern.MatchString(externalID) {
		return strings.ToUpper(externalID)
	}
	if name, ok := strings.CutPrefix(externalID, "wiiu:"); ok && name != "" && f.Layout == "cemu-graphic-pack" {
		return "cemu-" + shortcut.Id
	}
	return ""
}

func (m *Manager) game(user, shortcut *core.Record) (game, error) {
	app, err := m.pb.FindRecordById("apps", shortcut.GetString("app"))
	if err != nil {
		return game{}, err
	}

	f, err := m.feature(app)
	if err != nil {
		return game{}, err
	}

	if f.Layout == steamLayout {
		return m.steamGame(f, app, user, shortcut)
	}

	titleID := modTitle(f, shortcut)
	if titleID == "" {
		return game{}, ErrUnavailable
	}

	volume, err := m.volume(app, user, strings.ReplaceAll(f.TargetPath, "${titleId}", titleID))
	if err != nil {
		return game{}, err
	}

	g := game{
		key:     volume.Root + ":" + titleID,
		titleID: titleID,
		target:  volume.Path,
		layout:  layouts[f.Layout],
		volume:  volume,
	}
	if f.Layout == "cemu-graphic-pack" {
		id, err := shortcuts.StorageID(m.pb, shortcut.Id, user.Id)
		if err != nil {
			return game{}, err
		}
		g.cemuKey = "cemu-" + id
		if strings.HasPrefix(titleID, "cemu-") {
			g.titleID = g.cemuKey
		}
		g.key = volume.Root + ":" + g.cemuKey
	}
	return g, nil
}

func (m *Manager) steamGame(f feature, app, user, shortcut *core.Record) (game, error) {
	appID := shortcut.GetString("externalId")
	dir := installDir(shortcut)
	known, ok := steamGames[appID]
	if !ok || dir == "" {
		return game{}, ErrUnavailable
	}

	if known.onLinux {
		// Steam makes this folder for a game it runs with Proton.
		prefix, err := m.volume(app, user, path.Join(path.Dir(f.LinkPath), "compatdata", appID))
		if err != nil {
			return game{}, err
		}
		if _, err := os.Stat(path.Join(prefix.Root, prefix.Path)); err != nil {
			return game{}, ErrUnavailable
		}
	}

	volume, err := m.volume(app, user, strings.ReplaceAll(f.TargetPath, "${appId}", appID))
	if err != nil {
		return game{}, err
	}

	g := game{
		key:          volume.Root + ":" + appID,
		gameBananaID: known.gameBananaID,
		titleID:      appID,
		target:       path.Join(volume.Path, known.subdir),
		layout:       known.layout,
		volume:       volume,
		steam:        &steamLinks{app: app, feature: f, installDir: dir, game: known},
	}
	if known.bepInEx {
		g.loaderDir = volume.Path
	}

	return g, nil
}

// volume finds a folder of a player. A shared one is refused: a mod would reach everybody.
func (m *Manager) volume(app, user *core.Record, containerPath string) (sessions.Volume, error) {
	volume, err := m.sessions.Volume(app, user, containerPath)
	if err == nil && volume.Shared {
		err = ErrUnavailable
	}

	return volume, err
}

func (g game) open() (*store, error) {
	root, err := os.OpenRoot(g.volume.Root)
	if err != nil {
		return nil, err
	}

	// A pack installed before Cemu's first scan keeps its original storage key.
	if g.cemuKey != "" && g.cemuKey != g.titleID {
		if _, err := root.Stat(path.Join(parkedRoot, g.cemuKey)); err == nil {
			g.titleID = g.cemuKey
		}
	}
	return &store{root: root, uid: g.volume.UID, gid: g.volume.GID, layout: g.layout, titleID: g.titleID, target: g.target}, nil
}

func (m *Manager) State(ctx context.Context, user, shortcut *core.Record) (State, error) {
	g, err := m.game(user, shortcut)
	if err != nil {
		return State{}, err
	}

	// A source outage must not prevent managing local mods.
	id, err := m.gameID(ctx, g, shortcut)
	if err != nil && ctx.Err() == nil {
		m.logger.Warn("GameBanana game lookup failed", "shortcut", shortcut.Id, "err", err)
	}

	// Read before the folders: an install that ends in between then shows up twice
	// rather than not at all.
	m.mu.Lock()
	installs := make([]Install, 0, len(m.installs[g.key]))
	now := time.Now()
	for _, in := range m.installs[g.key] {
		installs = append(installs, in.snapshot(now))
	}
	m.mu.Unlock()

	state := State{Searchable: id != 0, Mods: []Mod{}, Installs: installs}
	s, err := g.open()
	if errors.Is(err, os.ErrNotExist) {
		return state, nil
	}
	if err != nil {
		return State{}, err
	}
	defer s.root.Close()

	state.Mods, err = s.list()
	return state, err
}

func (m *Manager) Search(ctx context.Context, user, shortcut *core.Record, query string, page int) (Page, error) {
	g, err := m.searchableGame(ctx, user, shortcut)
	if err != nil {
		return Page{}, err
	}

	return m.source.search(ctx, g.gameBananaID, query, page)
}

func (m *Manager) gameID(ctx context.Context, g game, shortcut *core.Record) (int, error) {
	if g.steam != nil {
		return g.gameBananaID, nil
	}
	var meta struct {
		Platform string `json:"platform"`
	}
	if shortcut.UnmarshalJSONField("metadata", &meta) != nil {
		return 0, nil
	}
	return m.source.resolveGame(ctx, shortcut.GetString("name"), meta.Platform)
}

func (m *Manager) searchableGame(ctx context.Context, user, shortcut *core.Record) (game, error) {
	g, err := m.game(user, shortcut)
	if err != nil {
		return game{}, err
	}
	g.gameBananaID, err = m.gameID(ctx, g, shortcut)
	if err == nil && g.gameBananaID == 0 {
		err = ErrUnavailable
	}

	return g, err
}

func (m *Manager) Files(ctx context.Context, user, shortcut *core.Record, modID int) ([]File, error) {
	if _, err := m.searchableGame(ctx, user, shortcut); err != nil {
		return nil, err
	}

	profile, err := m.source.mod(ctx, modID)
	if err != nil {
		return nil, err
	}

	return profile.usableFiles(), nil
}

func (m *Manager) SetEnabled(user, shortcut *core.Record, id string, enabled bool) error {
	return m.withStore(user, shortcut, func(s *store) error { return s.setEnabled(id, enabled) })
}

func (m *Manager) Remove(user, shortcut *core.Record, id string) error {
	return m.withStore(user, shortcut, func(s *store) error { return s.remove(id) })
}

func (m *Manager) withStore(user, shortcut *core.Record, fn func(*store) error) error {
	g, err := m.game(user, shortcut)
	if err != nil {
		return err
	}

	s, err := g.open()
	if err != nil {
		return err
	}
	defer s.root.Close()

	if err := fn(s); err != nil {
		return err
	}

	return m.relink(user, g)
}

// Install starts installing a mod and returns before it is done; State tells the rest.
func (m *Manager) Install(ctx context.Context, user, shortcut *core.Record, modID, fileID int) (Install, error) {
	g, err := m.searchableGame(ctx, user, shortcut)
	if err != nil {
		return Install{}, err
	}

	profile, err := m.source.mod(ctx, modID)
	if err != nil {
		return Install{}, err
	}

	files := profile.usableFiles()
	i := slices.IndexFunc(files, func(f File) bool { return f.ID == fileID })
	if i < 0 {
		return Install{}, ErrFileNotFound
	}

	in := &Install{ID: rand.Text(), ModID: modID, FileID: fileID, Name: profile.Name, Stage: "queued"}
	if err := m.announce(g, in); err != nil {
		return Install{}, err
	}

	s, work, release, err := m.begin(g)
	if err != nil {
		m.finish(g.key, in, err)
		return Install{}, err
	}
	accepted := *in

	from := origin{ModID: modID, FileID: fileID, URL: profile.URL, ThumbnailURL: profile.thumbnail()}
	go func() {
		defer release()
		m.finish(g.key, in, m.inTurn(g, func(ctx context.Context) error {
			if err := m.download(ctx, s.root, path.Join(work, archiveFile), files[i], in); err != nil {
				return err
			}

			return m.unpack(ctx, user, g, s, work, in, from)
		}))
	}()
	return accepted, nil
}

// Import installs a mod from an archive the user sends. It returns once the archive is
// received; State tells the rest.
func (m *Manager) Import(user, shortcut *core.Record, fileName string, body io.Reader) (Install, error) {
	g, err := m.game(user, shortcut)
	if err != nil {
		return Install{}, err
	}
	if !isArchive(fileName) {
		return Install{}, ErrUnusableArchive
	}

	s, work, release, err := m.begin(g)
	if err != nil {
		return Install{}, err
	}
	if _, err := writeFile(s.root, path.Join(work, archiveFile), body, MaxBytes); err != nil {
		release()
		return Install{}, err
	}

	name := strings.TrimSpace(strings.TrimSuffix(fileName, path.Ext(fileName)))
	in := &Install{ID: rand.Text(), Name: name, Stage: "queued"}
	if err := m.announce(g, in); err != nil {
		release()
		return Install{}, err
	}
	accepted := *in

	go func() {
		defer release()
		m.finish(g.key, in, m.inTurn(g, func(ctx context.Context) error {
			return m.unpack(ctx, user, g, s, work, in, origin{})
		}))
	}()
	return accepted, nil
}

func (m *Manager) unpack(ctx context.Context, user *core.Record, g game, s *store, work string, in *Install, from origin) error {
	m.mu.Lock()
	in.Stage = "installing"
	m.mu.Unlock()
	if g.loaderDir != "" {
		if err := m.installBepInEx(ctx, s, work, g.loaderDir); err != nil {
			return fmt.Errorf("install BepInEx: %w", err)
		}
	}

	if err := s.install(ctx, work, in.Name, from); err != nil {
		return err
	}

	return m.relink(user, g)
}

func (m *Manager) announce(g game, in *Install) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	// Failures are shown until the next attempt.
	pending := m.installs[g.key]
	if in.FileID != 0 && slices.ContainsFunc(pending, func(other *Install) bool { return other.FileID == in.FileID && other.Error == "" }) {
		return ErrBusy
	}

	pending = slices.DeleteFunc(pending, func(other *Install) bool { return other.Error != "" })
	m.installs[g.key] = append(pending, in)
	return nil
}

// begin opens the folder of a game's app with a temporary folder to work in, until release.
func (m *Manager) begin(g game) (s *store, work string, release func(), err error) {
	if err := os.MkdirAll(g.volume.Root, 0o755); err != nil {
		return nil, "", nil, err
	}
	s, err = g.open()
	if err != nil {
		return nil, "", nil, err
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	// Whatever is there while nothing is in progress was cut short by a restart.
	if m.works[g.volume.Root] == 0 {
		err = s.root.RemoveAll(tmpDir)
	}
	work = path.Join(tmpDir, rand.Text())
	if err == nil {
		err = s.mkdir(work)
	}
	if err != nil {
		s.root.Close()
		return nil, "", nil, err
	}

	m.works[g.volume.Root]++
	return s, work, func() {
		if err := s.root.RemoveAll(work); err != nil {
			m.logger.Warn("mod leftovers not removed", "path", work, "err", err)
		}
		s.root.Close()
		m.mu.Lock()
		m.works[g.volume.Root]--
		m.mu.Unlock()
	}, nil
}

func (m *Manager) inTurn(g game, install func(context.Context) error) error {
	m.mu.Lock()
	queue := m.queues[g.key]
	if queue == nil {
		queue = &sync.Mutex{}
		m.queues[g.key] = queue
	}
	m.mu.Unlock()
	queue.Lock()
	defer queue.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), installTimeout)
	defer cancel()
	return install(ctx)
}

func (m *Manager) finish(key string, in *Install, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if err == nil {
		m.installs[key] = slices.DeleteFunc(m.installs[key], func(other *Install) bool { return other == in })
		return
	}

	m.logger.Warn("mod install failed", "job", in.ID, "mod", in.ModID, "file", in.FileID, "stage", in.Stage, "downloaded", in.Downloaded, "total", in.Total, "err", err)
	switch {
	case errors.Is(err, ErrUnusableArchive):
		in.Error = "unusable"
	case errors.Is(err, ErrSource):
		in.Error = "source"
	default:
		in.Error = "failed"
	}
}

func (m *Manager) download(ctx context.Context, root *os.Root, dest string, file File, in *Install) error {
	m.mu.Lock()
	in.Stage = "connecting"
	m.mu.Unlock()
	if in.ModID != 0 {
		m.logger.Info("connecting to GameBanana", "job", in.ID, "mod", in.ModID, "file", in.FileID)
	}

	out, err := root.Create(dest)
	if err != nil {
		return err
	}
	d := &download{manager: m, out: out, in: in}
	d.parts[0].end = MaxBytes + 1
	err = d.transfer(ctx, file, "", 2)
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	return err
}

func (d *download) transfer(ctx context.Context, file File, etag string, retries int) error {
	m, in := d.manager, d.in
	offset := d.prefix()
	byteRange := ""
	if offset > 0 {
		byteRange = fmt.Sprintf("%d-", offset)
	}
	attempt, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	d.finish = cancel
	connectTimeout := m.source.stall
	if offset > 0 {
		connectTimeout = min(connectTimeout, 30*time.Second)
	}
	stalled := time.AfterFunc(connectTimeout, func() { cancel(context.DeadlineExceeded) })
	defer stalled.Stop()

	resp, err := m.source.request(attempt, file.url, byteRange, etag)
	if err != nil {
		if cause := context.Cause(attempt); cause != nil {
			if offset > 0 && ctx.Err() == nil && retries > 0 {
				m.logger.Warn("mod resume connection stalled", "job", in.ID, "offset", offset)
				return d.transfer(ctx, file, etag, retries-1)
			}
			return fmt.Errorf("%w: connecting: %w", ErrSource, cause)
		}
		return err
	}
	host := resp.Request.URL.Hostname()
	if offset > 0 {
		// Never append a different archive or the start of the file to a partial download.
		want := fmt.Sprintf("bytes %d-%d/%d", offset, in.Total-1, in.Total)
		if resp.Header.Get("Content-Range") != want || resp.Header.Get("ETag") != etag || resp.ContentLength > 0 && resp.ContentLength != in.Total-offset {
			resp.Body.Close()
			return fmt.Errorf("%w: %s: invalid resume response", ErrSource, host)
		}
	} else {
		m.mu.Lock()
		in.Total = resp.ContentLength
		if in.Total <= 0 {
			in.Total = file.Size
		}
		in.startedAt = time.Now()
		in.sampleAt = in.startedAt
		m.mu.Unlock()
	}
	if in.ModID != 0 {
		m.logger.Info("mod download started", "job", in.ID, "mod", in.ModID, "file", in.FileID, "host", host, "offset", offset, "total", in.Total)
	}
	if in.Total > MaxBytes {
		resp.Body.Close()
		return errTooLarge
	}
	tag := resp.Header.Get("ETag")
	ranges := len(tag) >= 2 && tag[0] == '"' && tag[len(tag)-1] == '"' && resp.Header.Get("Accept-Ranges") == "bytes"
	idle := m.source.stall
	if (ranges || offset > 0) && in.Total > 0 && retries > 0 {
		idle = min(idle, 20*time.Second)
	}
	stalled.Reset(idle)
	body := &progressReader{r: resp.Body, report: func() { stalled.Reset(idle) }}
	stream := &downloadStream{d: d, pos: offset}
	if offset == 0 && in.ModID != 0 && ranges && resp.ContentLength >= 1<<20 {
		stream.accelerate = func() { d.startRanges(attempt, resp.Request.URL.String(), tag) }
	}
	_, err = io.Copy(stream, io.LimitReader(body, MaxBytes-offset+1))
	resp.Body.Close()
	stalled.Stop()
	cause := context.Cause(attempt)
	cancel(nil)
	d.workers.Wait()
	if errors.Is(err, errDownloadComplete) || errors.Is(cause, errDownloadComplete) {
		err = nil
	}
	if in.Downloaded > MaxBytes {
		return errTooLarge
	}
	if err != nil && !errors.Is(err, body.err) {
		return err
	}
	if err == nil && (in.Total <= 0 || in.Downloaded == in.Total) {
		if in.ModID != 0 {
			m.logger.Info("mod download complete", "job", in.ID, "file", in.FileID, "bytes", in.Downloaded, "elapsed", time.Since(in.startedAt).Round(time.Millisecond))
		}
		return nil
	}
	if err == nil {
		err = io.ErrUnexpectedEOF
	}
	if cause != nil {
		err = cause
	}
	if next := d.prefix(); retries > 0 && ctx.Err() == nil && next > 0 && next < in.Total && (ranges || offset > 0) {
		m.logger.Warn("resuming interrupted mod download", "job", in.ID, "file", in.FileID, "host", host, "offset", next, "err", err)
		return d.transfer(ctx, file, tag, retries-1)
	}
	return fmt.Errorf("%w: %s: %w", ErrSource, host, err)
}

type progressReader struct {
	r      io.Reader
	err    error
	report func()
}

func (p *progressReader) Read(b []byte) (int, error) {
	n, err := p.r.Read(b)
	if err != nil && err != io.EOF {
		p.err = err
	}
	if n > 0 {
		p.report()
	}
	return n, err
}
