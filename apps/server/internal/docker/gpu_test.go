package docker

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestPickGPU(t *testing.T) {
	tests := []struct {
		name          string
		drivers       []string
		nvidiaRuntime bool
		want          string
	}{
		{"no card", nil, false, GPUNone},
		{"runtime left without a card", nil, true, GPUNone},
		{"amd", []string{"amdgpu"}, false, GPUDRI},
		{"nvidia with the toolkit", []string{"nvidia"}, true, GPUNvidia},
		{"nvidia without the toolkit", []string{"nvidia"}, false, GPUNone},
		{"laptop with the toolkit", []string{"i915", "nvidia"}, true, GPUNvidia},
		{"laptop without the toolkit", []string{"i915", "nvidia"}, false, GPUDRI},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := pickGPU(tt.drivers, tt.nvidiaRuntime); got != tt.want {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestRenderDrivers(t *testing.T) {
	root := t.TempDir()
	driver := filepath.Join(root, "drivers", "amdgpu")
	class := filepath.Join(root, "drm")
	for _, dir := range []string{driver, filepath.Join(class, "renderD128", "device"), filepath.Join(class, "renderD129", "device"), filepath.Join(class, "card0", "device")} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}

	if err := os.Symlink(driver, filepath.Join(class, "renderD128", "device", "driver")); err != nil {
		t.Fatal(err)
	}

	if got := renderDrivers(class); !slices.Equal(got, []string{"amdgpu"}) {
		t.Errorf("got %v", got)
	}
}
