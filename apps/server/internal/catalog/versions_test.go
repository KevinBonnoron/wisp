package catalog

import "testing"

func TestCatalogVersions(t *testing.T) {
	for _, tc := range []struct {
		installed, available string
		want                 bool
	}{
		{"", "1.0.0", true}, {"1.0.9", "1.0.10", true}, {"1.0.10", "1.0.9", false},
		{"1.0.0", "1.0.0", false}, {"1.0.0-rc.2", "1.0.0", true}, {"1.0.0", "1.0.0-rc.3", false},
		{"unknown", "1.0.0", false}, {"1.0.0", "invalid", false},
	} {
		if Newer(tc.available, tc.installed) != tc.want {
			t.Errorf("unexpected upgrade for %q to %q", tc.installed, tc.available)
		}
	}
}

func TestRejectUpgradeMountConflict(t *testing.T) {
	base := Spec{SchemaVersion: schemaVersion, Slug: "example", Version: "1.0.0", Name: "Example", Icon: "icon.svg", Container: Container{Image: "example"}, Volumes: []Volume{{ID: "config", Scope: "perUser", HostPath: "example", ContainerPath: "/config", Mode: "rw"}}}
	target := base
	target.Volumes = append(target.Volumes, Volume{ID: "assets", Scope: "shared", HostPath: "/data/assets", ContainerPath: "/assets", Mode: "ro"})
	if err := ValidateUpgrade(&base, &target, &target); err != nil {
		t.Fatal(err)
	}
	conflict := Merge(target, &Overrides{Volumes: []Volume{{ID: "custom", Scope: "shared", HostPath: "/custom", ContainerPath: "/assets/", Mode: "ro"}}})
	if ValidateUpgrade(&base, &target, &conflict) == nil {
		t.Fatal("allowed new mount to hide existing data")
	}
	target.Volumes[0].Scope = "shared"
	if ValidateUpgrade(&base, &target, &target) == nil {
		t.Fatal("allowed implicit sharing of profile data")
	}
}
