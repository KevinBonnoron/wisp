package catalog

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestMergeKeepsMountsAddedToTheCatalog(t *testing.T) {
	base := Spec{Volumes: []Volume{{ID: "library", HostPath: "/data/shared/lib", ContainerPath: "/lib", Mounts: []GroupedMount{{Name: "common", Mode: "rw"}, {Name: "downloading", Mode: "rw"}}}}}
	overrides := &Overrides{Volumes: []Volume{{ID: "library", HostPath: "/mnt/nas", ContainerPath: "/lib", Mounts: []GroupedMount{{Name: "common", Mode: "rw", HostPath: "/mnt/ssd/common"}}}}}

	merged := Merge(base, overrides)
	want := []EffectiveMount{
		{HostPath: "/mnt/ssd/common", ContainerPath: "/lib/common", Mode: "rw"},
		{HostPath: "/mnt/nas/downloading", ContainerPath: "/lib/downloading", Mode: "rw"},
	}
	if got := merged.Volumes[0].Expand(); !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}

	if len(overrides.Volumes[0].Mounts) != 1 {
		t.Error("merging must not change the stored overrides")
	}
}

func TestMergeNullTurnsFeatureOff(t *testing.T) {
	base := Spec{Features: map[string]json.RawMessage{"shortcuts": json.RawMessage(`{}`), "mods": json.RawMessage(`{}`)}}

	var overrides Overrides
	if err := json.Unmarshal([]byte(`{"features":{"shortcuts":null}}`), &overrides); err != nil {
		t.Fatal(err)
	}

	merged := Merge(base, &overrides)
	if _, ok := merged.Features["shortcuts"]; ok {
		t.Error("a null override must turn the feature off")
	}

	if _, ok := merged.Features["mods"]; !ok {
		t.Error("other features must stay on")
	}
}
