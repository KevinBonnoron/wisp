package config

import (
	"net"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"time"
)

var devBrowseRoot string

type Config struct {
	HTTPAddr          string
	PocketBaseDir     string
	DataRoot          string
	HostDataRoot      string
	BrowseRoots       []string
	DevBrowseRoot     bool
	DockerNetwork     string
	GPU               string
	IdleTimeout       time.Duration
	CleanupInterval   time.Duration
	SessionRetention  time.Duration
	SpawnTimeout      time.Duration
	PullTimeout       time.Duration
	PublicBaseURL     string
	SuperuserEmail    string
	SuperuserPassword string
	AllowRegistration bool
}

func (cfg Config) FolderRoots() []string {
	roots := []string{filepath.Join(cfg.DataRoot, "shared")}
	for _, path := range cfg.BrowseRoots {
		path = filepath.Clean(path)
		if filepath.IsAbs(path) && path != "/" && !slices.Contains(roots, path) {
			roots = append(roots, path)
		}
	}
	if cfg.DevBrowseRoot {
		host, _, err := net.SplitHostPort(cfg.HTTPAddr)
		if err == nil && (host == "localhost" || net.ParseIP(host).IsLoopback()) {
			roots = append(roots, "/")
		}
	}
	return roots
}

func Load() Config {
	return Config{
		HTTPAddr:          getEnv("HTTP_ADDR", ":8080"),
		PocketBaseDir:     getEnv("PB_DATA_DIR", "./pb_data"),
		DataRoot:          getEnv("DATA_ROOT", "/data"),
		HostDataRoot:      getEnv("HOST_DATA_ROOT", ""),
		BrowseRoots:       filepath.SplitList(os.Getenv("BROWSE_ROOTS")),
		DevBrowseRoot:     devBrowseRoot == "true",
		DockerNetwork:     getEnv("DOCKER_NETWORK", "launcher-net"),
		GPU:               getEnv("GPU", ""),
		IdleTimeout:       getDuration("IDLE_TIMEOUT", 30*time.Minute),
		CleanupInterval:   getDuration("CLEANUP_INTERVAL", 60*time.Second),
		SessionRetention:  getDuration("SESSION_RETENTION", 24*time.Hour),
		SpawnTimeout:      getDuration("SPAWN_TIMEOUT", 30*time.Second),
		PullTimeout:       getDuration("PULL_TIMEOUT", 10*time.Minute),
		PublicBaseURL:     getEnv("PUBLIC_BASE_URL", "http://localhost:8080"),
		SuperuserEmail:    getEnv("PB_SUPERUSER_EMAIL", ""),
		SuperuserPassword: getEnv("PB_SUPERUSER_PASSWORD", ""),
		AllowRegistration: getBool("ALLOW_REGISTRATION", true),
	}
}

func getEnv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}

	return fallback
}

func getDuration(key string, fallback time.Duration) time.Duration {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}

	return fallback
}

func getBool(key string, fallback bool) bool {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}

	return fallback
}
