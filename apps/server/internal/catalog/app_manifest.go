package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"path/filepath"
	"strings"
)

const schemaVersion = 1

type appManifest struct {
	Schema        string                     `json:"$schema"`
	SchemaVersion int                        `json:"schemaVersion"`
	Version       string                     `json:"version"`
	Name          string                     `json:"name"`
	Icon          string                     `json:"icon"`
	Category      string                     `json:"category"`
	Container     Container                  `json:"container"`
	Volumes       ordered[volumeManifest]    `json:"volumes"`
	Features      map[string]json.RawMessage `json:"features"`
}

type volumeManifest struct {
	Scope         string                `json:"scope"`
	HostPath      string                `json:"hostPath"`
	ContainerPath string                `json:"containerPath"`
	Mode          string                `json:"mode"`
	Mounts        []GroupedMount        `json:"mounts"`
	Files         ordered[fileManifest] `json:"files"`
}

type fileManifest struct {
	Path       string `json:"path"`
	SingleFile bool   `json:"singleFile"`
	Required   bool   `json:"required"`
	MaxBytes   int64  `json:"maxBytes"`
}

// Keep the author's display order in the installation form.
type ordered[T any] []named[T]

type named[T any] struct {
	id    string
	value T
}

func (items *ordered[T]) UnmarshalJSON(data []byte) error {
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if token, err := dec.Token(); err != nil || token != json.Delim('{') {
		return errors.New("expected an object keyed by ID")
	}
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			return err
		}
		id := key.(string)
		if !idRe.MatchString(id) {
			return fmt.Errorf("invalid ID %q", id)
		}
		var value T
		if err := dec.Decode(&value); err != nil {
			return fmt.Errorf("%s: %w", id, err)
		}
		*items = append(*items, named[T]{id, value})
	}
	return nil
}

func relativePath(p string) bool {
	return fs.ValidPath(p) && p != "." && !strings.ContainsAny(p, "\\:\x00")
}

func (app *appManifest) normalize(slug, defaultLocale, dataRoot string) (Spec, error) {
	s := Spec{
		SchemaVersion: app.SchemaVersion, Slug: slug, Version: app.Version, Name: app.Name,
		Icon: app.Icon, Category: app.Category, DefaultLocale: defaultLocale,
		Container: app.Container, Features: app.Features, Volumes: make([]Volume, 0, len(app.Volumes)),
	}
	if s.Icon == "" {
		s.Icon = "icon.svg"
	}
	implicitProfile := false
	for _, item := range app.Volumes {
		v := item.value
		if v.Scope == "perUser" && v.HostPath == "" {
			if implicitProfile {
				return Spec{}, errors.New("only one per-user volume may omit hostPath")
			}
			implicitProfile = true
			v.HostPath = slug
		}
		if !relativePath(v.HostPath) {
			return Spec{}, fmt.Errorf("invalid relative hostPath for volume %q", item.id)
		}
		if v.Scope == "shared" {
			v.HostPath = filepath.Join(dataRoot, "shared", v.HostPath)
		}
		if v.Mounts != nil {
			if len(v.Mounts) == 0 || len(v.Files) != 0 {
				return Spec{}, fmt.Errorf("invalid grouped volume %q", item.id)
			}
			for _, mount := range v.Mounts {
				if mount.HostPath != "" || mount.ContainerPath != "" {
					return Spec{}, fmt.Errorf("mount overrides not allowed in volume %q", item.id)
				}
			}
		} else if v.Mode == "" {
			v.Mode = "ro"
			if v.Scope == "perUser" {
				v.Mode = "rw"
			}
		}
		s.Volumes = append(s.Volumes, Volume{ID: item.id, Scope: v.Scope, HostPath: v.HostPath, ContainerPath: v.ContainerPath, Mode: v.Mode, Mounts: v.Mounts})
		for _, f := range v.Files {
			s.Files = append(s.Files, AppFile{ID: f.id, Volume: item.id, Path: f.value.Path, SingleFile: f.value.SingleFile, Required: f.value.Required, MaxBytes: f.value.MaxBytes})
		}
	}
	if raw, ok := s.Features["shortcuts"]; ok {
		var shortcuts FeatureShortcuts
		if err := json.Unmarshal(raw, &shortcuts); err != nil {
			return Spec{}, err
		}
		if shortcuts.Provider == "library-file" && shortcuts.ContainerPath == "" {
			shortcuts.ContainerPath = "/config/.local/share/wisp/library.json"
			s.Features["shortcuts"], _ = json.Marshal(shortcuts)
		}
		if shortcuts.Provider == "" || !path.IsAbs(shortcuts.ContainerPath) {
			return Spec{}, errors.New("invalid shortcuts provider or containerPath")
		}
	}
	if err := validateSpec(&s, slug); err != nil {
		return Spec{}, err
	}
	return s, nil
}
