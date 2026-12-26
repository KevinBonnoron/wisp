package catalog

import (
	"encoding/json"
	"slices"
)

// Overrides is the stored shape of apps.spec for catalog-installed apps: a
// subset of Spec carrying only the fields the wizard collected from the user.
type Overrides struct {
	Container *Container                 `json:"container,omitempty"`
	Volumes   []Volume                   `json:"volumes,omitempty"`
	Features  map[string]json.RawMessage `json:"features,omitempty"`
}

// withCatalogMounts adds the subfolders the catalog got since the app was configured.
func withCatalogMounts(override, base Volume) Volume {
	if !override.IsGrouped() {
		return override
	}

	mounts := slices.Clone(override.Mounts)
	for _, mount := range base.Mounts {
		if !slices.ContainsFunc(mounts, func(m GroupedMount) bool { return m.Name == mount.Name }) {
			mounts = append(mounts, mount)
		}
	}

	override.Mounts = mounts
	return override
}

// Merge folds overrides into a base Spec, producing the effective spec a
// session should use. The base must be non-nil; overrides may be nil.
func Merge(base Spec, overrides *Overrides) Spec {
	if overrides == nil {
		return base
	}

	out := base
	if overrides.Container != nil {
		c := base.Container
		if overrides.Container.Image != "" {
			c.Image = overrides.Container.Image
		}

		if len(overrides.Container.Env) > 0 {
			merged := make(map[string]string, len(base.Container.Env)+len(overrides.Container.Env))
			for k, v := range base.Container.Env {
				merged[k] = v
			}

			for k, v := range overrides.Container.Env {
				merged[k] = v
			}

			c.Env = merged
		}

		out.Container = c
	}

	if len(overrides.Volumes) > 0 {
		byID := make(map[string]int, len(base.Volumes))
		for i, v := range base.Volumes {
			byID[v.ID] = i
		}

		merged := append([]Volume(nil), base.Volumes...)
		for _, v := range overrides.Volumes {
			if idx, ok := byID[v.ID]; ok {
				merged[idx] = withCatalogMounts(v, merged[idx])
				continue
			}

			byID[v.ID] = len(merged)
			merged = append(merged, v)
		}

		out.Volumes = merged
	}

	if len(overrides.Features) > 0 {
		merged := make(map[string]json.RawMessage, len(base.Features)+len(overrides.Features))
		for k, v := range base.Features {
			merged[k] = v
		}

		for k, v := range overrides.Features {
			// null turns off a feature the catalog declares.
			if string(v) == "null" {
				delete(merged, k)
				continue
			}

			merged[k] = v
		}

		out.Features = merged
	}

	return out
}
