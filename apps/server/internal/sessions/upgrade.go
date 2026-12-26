package sessions

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/catalog"
)

var (
	ErrUpgradeConflict = errors.New("app is busy or its catalog version changed")
	ErrUpgradeConfig   = errors.New("incompatible app configuration")
)

type UpgradePlan struct {
	From string `json:"from"`
	To   string `json:"to"`
}

func (m *Manager) PinInstall(ctx context.Context, rec *core.Record) error {
	source := rec.GetString("catalogSource")
	if source == "" {
		rec.Set("catalogSpec", nil)
		return nil
	}
	entry, err := m.catalog.Find(ctx, source, rec.GetString("slug"))
	if err != nil {
		return err
	}
	if version := rec.GetString("version"); entry == nil || version != "" && version != entry.Spec.Version {
		return ErrUpgradeConflict
	}
	rec.Set("version", entry.Spec.Version)
	rec.Set("catalogSpec", entry.Spec)
	_, _, err = m.catalogSpecs(rec)
	return err
}

func mergedSpec(base catalog.Spec, overrides *catalog.Overrides) (*catalog.Spec, error) {
	spec := catalog.Merge(base, overrides)
	for _, file := range base.Files {
		if !file.SingleFile {
			continue
		}
		i := slices.IndexFunc(base.Volumes, func(v catalog.Volume) bool { return v.ID == file.Volume })
		if i < 0 {
			return nil, ErrUpgradeConfig
		}
		v := spec.Volumes[i]
		if v.ContainerPath != base.Volumes[i].ContainerPath || v.Scope != "shared" || v.Mode != "ro" || v.IsGrouped() {
			return nil, ErrUpgradeConfig
		}
		target := filepath.Join(v.ContainerPath, file.Path)
		profile, _, _, err := findMount(&base, target)
		if err != nil {
			return nil, ErrUpgradeConfig
		}
		actual, _, suffix, err := findMount(&spec, target)
		if err != nil || actual.ID != profile.ID || actual.ContainerPath != profile.ContainerPath || actual.Scope != "perUser" || actual.IsGrouped() || suffix == "" {
			return nil, ErrUpgradeConfig
		}
	}
	return &spec, nil
}

// A nil request returns the preview without modifying the installation.
func (m *Manager) Upgrade(ctx context.Context, id string, request *UpgradePlan) (UpgradePlan, error) {
	var preview UpgradePlan
	rec, err := m.LoadApp(id)
	if err != nil {
		return preview, err
	}
	source, slug := rec.GetString("catalogSource"), rec.GetString("slug")
	if source == "" {
		return preview, ErrUpgradeConfig
	}
	entry, err := m.catalog.Find(ctx, source, slug)
	if err != nil {
		return preview, err
	}
	preview.From = rec.GetString("version")
	if entry == nil || !catalog.Newer(entry.Spec.Version, preview.From) {
		return preview, ErrUpgradeConflict
	}
	preview.To = entry.Spec.Version
	if request != nil && (request.From != preview.From || request.To != preview.To) {
		return preview, ErrUpgradeConflict
	}
	old, current, err := m.catalogSpecs(rec)
	if err != nil {
		return preview, ErrUpgradeConfig
	}
	original := rec.GetString("spec")
	if err := migrateVolumes(rec, old, &entry.Spec); err != nil {
		return preview, ErrUpgradeConfig
	}
	rec.Set("catalogSpec", entry.Spec)
	rec.Set("version", preview.To)
	_, next, err := m.catalogSpecs(rec)
	if err != nil || catalog.ValidateUpgrade(old, &entry.Spec, next) != nil {
		return preview, ErrUpgradeConfig
	}
	if request == nil {
		return preview, nil
	}

	m.upgradeMu.Lock()
	defer m.upgradeMu.Unlock()
	err = m.pb.RunInTransaction(func(tx core.App) error {
		fresh, err := tx.FindRecordById(collectionApps, id)
		if err != nil || fresh.GetString("version") != preview.From || fresh.GetString("spec") != original || fresh.GetString("catalogSource") != source || fresh.GetString("slug") != slug || readState(fresh).ImageStatus == ImageStatusPulling {
			return ErrUpgradeConflict
		}
		active, err := tx.CountRecords(collectionSessions, dbx.HashExp{"app": id}, dbx.In("status", "starting", "ready", "stopping"))
		if err != nil {
			return err
		}
		if active > 0 {
			return ErrUpgradeConflict
		}
		fresh.Set("version", preview.To)
		fresh.Set("catalogSpec", entry.Spec)
		fresh.Set("spec", rec.Get("spec"))
		if current.Container.Image != next.Container.Image {
			fresh.Set("state", AppState{ImageStatus: ImageStatusNotPulled})
		}
		if err := tx.Save(fresh); err != nil {
			return fmt.Errorf("save configuration upgrade: %w", err)
		}
		return nil
	})
	return preview, err
}
