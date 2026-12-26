package catalog

import (
	"fmt"
	"path"
	"slices"

	"github.com/pocketbase/pocketbase/core"
	"golang.org/x/mod/semver"
)

func Newer(version, installed string) bool {
	return semver.IsValid("v"+version) && (installed == "" || semver.IsValid("v"+installed) && semver.Compare("v"+version, "v"+installed) > 0)
}

func ValidateUpgrade(old, target, merged *Spec) error {
	if err := validateSpec(merged, old.Slug); err != nil {
		return err
	}
	for _, volume := range old.Volumes {
		i := slices.IndexFunc(target.Volumes, func(v Volume) bool { return v.ID == volume.ID })
		if i >= 0 && target.Volumes[i].Scope != volume.Scope {
			return fmt.Errorf("cannot change the scope of %s implicitly", volume.ID)
		}
	}
	destinations := make(map[string]bool)
	for _, volume := range merged.Volumes {
		for _, mount := range volume.Expand() {
			dest := path.Clean(mount.ContainerPath)
			if destinations[dest] {
				return fmt.Errorf("conflicting mounts at %s", dest)
			}
			destinations[dest] = true
		}
	}
	return nil
}

func MarkUpgrades(app core.App, entries []Entry) error {
	var installed []struct {
		Slug    string `db:"slug"`
		Source  string `db:"catalogSource"`
		Version string `db:"version"`
	}
	if err := app.DB().NewQuery("SELECT slug, catalogSource, version FROM apps WHERE catalogSource != ''").All(&installed); err != nil {
		return err
	}
	bySlug := make(map[string]*Entry, len(entries))
	for i := range entries {
		bySlug[entries[i].Slug] = &entries[i]
	}
	for _, rec := range installed {
		entry := bySlug[rec.Slug]
		if entry != nil && entry.CatalogSource == rec.Source && Newer(entry.Spec.Version, rec.Version) {
			entry.UpgradeFrom = &rec.Version
		}
	}
	return nil
}
