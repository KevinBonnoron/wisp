package docker

import (
	"context"
	"path/filepath"
	"slices"
)

const (
	GPUNvidia = "nvidia"
	GPUDRI    = "dri"
	GPUNone   = "none"
)

// DetectGPU returns how to give the host's graphics card to the sessions.
func (c *Client) DetectGPU(ctx context.Context) string {
	info, err := c.cli.Info(ctx)
	if err != nil {
		return pickGPU(renderDrivers("/sys/class/drm"), false)
	}

	_, nvidiaRuntime := info.Runtimes["nvidia"]
	return pickGPU(renderDrivers("/sys/class/drm"), nvidiaRuntime)
}

// renderDrivers lists the kernel driver of each render node. sysfs shows the host's cards even
// inside a container, where /dev/dri is empty.
func renderDrivers(drmClass string) []string {
	nodes, _ := filepath.Glob(filepath.Join(drmClass, "renderD*"))
	drivers := make([]string, 0, len(nodes))
	for _, node := range nodes {
		target, err := filepath.EvalSymlinks(filepath.Join(node, "device", "driver"))
		if err != nil {
			continue
		}

		drivers = append(drivers, filepath.Base(target))
	}

	return drivers
}

func pickGPU(drivers []string, nvidiaRuntime bool) string {
	if nvidiaRuntime && slices.Contains(drivers, "nvidia") {
		return GPUNvidia
	}

	// NVIDIA's own driver needs the container toolkit: its render node alone is no use.
	if slices.ContainsFunc(drivers, func(driver string) bool { return driver != "nvidia" }) {
		return GPUDRI
	}

	return GPUNone
}
