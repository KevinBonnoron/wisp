package sessions

import (
	"encoding/json"
	"os"
	"slices"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

// RestoreLibraries reimports existing manifests after library upgrades.
func (m *Manager) RestoreLibraries() error {
	var scopes []struct {
		User string `db:"user"`
		App  string `db:"app"`
	}
	err := m.pb.DB().NewQuery(`
		SELECT DISTINCT s.user, s.app FROM sessions s
		WHERE NOT EXISTS (SELECT 1 FROM app_shortcuts g WHERE g.user IN ('', s.user) AND g.app = s.app)
		UNION
		SELECT user, app FROM app_shortcuts WHERE user != '' AND json_extract(nullif(metadata, ''), '$.platform') = 'switch'
	`).All(&scopes)
	if err != nil {
		return err
	}

	for _, scope := range scopes {
		key := shortcuts.WatchKey{UserID: scope.User, AppID: scope.App}
		if err := m.restoreLibrary(key); err != nil {
			m.logger.Warn("restore game library failed", "scope", key.String(), "err", err)
		}
	}
	return nil
}

func (m *Manager) restoreLibrary(key shortcuts.WatchKey) error {
	app, err := m.pb.FindRecordById(collectionApps, key.AppID)
	if err != nil {
		return err
	}
	cfg, err := m.readShortcutsFeature(app)
	if err != nil || cfg == nil {
		return err
	}
	user, err := m.pb.FindRecordById("users", key.UserID)
	if err != nil {
		return err
	}
	path, err := m.resolveContainerPath(app, user, cfg.ContainerPath)
	if err != nil {
		return err
	}
	if _, err := os.Stat(path); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	return m.shortcuts.Scan(key, path, *cfg)
}

func migrateVolumes(rec *core.Record, old, target *catalog.Spec) error {
	var fields map[string]json.RawMessage
	if rec.GetString("spec") != "" {
		if err := rec.UnmarshalJSONField("spec", &fields); err != nil {
			return err
		}
	}
	var volumes []catalog.Volume
	if raw := fields["volumes"]; len(raw) != 0 {
		if err := json.Unmarshal(raw, &volumes); err != nil {
			return err
		}
	}
	changed := false
	for _, previous := range old.Volumes {
		match := func(v catalog.Volume) bool { return v.ID == previous.ID }
		i := slices.IndexFunc(target.Volumes, match)
		if i < 0 {
			continue
		}
		next := target.Volumes[i]
		j := slices.IndexFunc(volumes, match)
		if j < 0 {
			if next.HostPath != previous.HostPath {
				next.HostPath = previous.HostPath
				volumes = append(volumes, next)
				changed = true
			}
			continue
		}
		// A folder selection saves the whole volume, including the old defaults.
		v := &volumes[j]
		if previous.IsGrouped() != next.IsGrouped() {
			if v.IsGrouped() || v.Mode != previous.Mode {
				return ErrUpgradeConfig
			}
			v.Mounts = next.Mounts
			changed = true
		}
		if v.ContainerPath == previous.ContainerPath && v.ContainerPath != next.ContainerPath {
			v.ContainerPath = next.ContainerPath
			changed = true
		}
		if v.Mode == previous.Mode && v.Mode != next.Mode {
			v.Mode = next.Mode
			changed = true
		}
	}
	if changed {
		if fields == nil {
			fields = make(map[string]json.RawMessage)
		}
		raw, err := json.Marshal(volumes)
		if err != nil {
			return err
		}
		fields["volumes"] = raw
		rec.Set("spec", fields)
	}
	return nil
}
