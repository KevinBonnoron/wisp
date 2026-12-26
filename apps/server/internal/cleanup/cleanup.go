package cleanup

import (
	"context"
	"log/slog"
	"time"

	"github.com/KevinBonnoron/wisp/internal/config"
	"github.com/KevinBonnoron/wisp/internal/docker"
	"github.com/KevinBonnoron/wisp/internal/sessions"
)

type Runner struct {
	cfg    config.Config
	mgr    *sessions.Manager
	docker *docker.Client
	logger *slog.Logger
}

func New(cfg config.Config, mgr *sessions.Manager, dk *docker.Client, logger *slog.Logger) *Runner {
	return &Runner{cfg: cfg, mgr: mgr, docker: dk, logger: logger}
}

// StopAll synchronously removes every session container and marks every active
// session stopped, including those whose container is already gone. It runs at
// both ends of the process: sessions never outlive it.
func (r *Runner) StopAll(ctx context.Context) {
	containers, err := r.docker.ListLauncherSessions(ctx, true)
	if err != nil {
		r.logger.Warn("stop all: docker list failed", "err", err)
	}

	for sid, containerID := range containers {
		r.logger.Info("stop all: removing session container", "session", sid, "container", containerID)
		_ = r.docker.Stop(ctx, containerID, 5*time.Second)
	}

	active, err := r.mgr.ListAllSessions("active", 0, 0)
	if err != nil {
		r.logger.Warn("stop all: list sessions failed", "err", err)
	}

	for _, rec := range active {
		r.mgr.MarkStopped(rec)
	}
}

func (r *Runner) stopDeadSessions(ctx context.Context) {
	// Sessions before containers: one becoming ready in between would look dead.
	ready, err := r.mgr.ListAllSessions("ready", 0, 0)
	if err != nil {
		r.logger.Warn("cleanup: list ready sessions failed", "err", err)
		return
	}

	if len(ready) == 0 {
		return
	}

	running, err := r.docker.ListLauncherSessions(ctx, false)
	if err != nil {
		r.logger.Warn("cleanup: docker list failed", "err", err)
		return
	}

	for _, rec := range ready {
		if _, ok := running[rec.Id]; ok {
			continue
		}

		r.logger.Info("cleanup: session container is no longer running", "session", rec.Id)
		if err := r.mgr.Stop(ctx, rec); err != nil {
			r.logger.Warn("cleanup: stop failed", "session", rec.Id, "err", err)
		}
	}
}

func (r *Runner) Start(ctx context.Context) {
	ticker := time.NewTicker(r.cfg.CleanupInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			r.logger.Info("cleanup loop exiting")
			return
		case <-ticker.C:
			r.tick(ctx)
		}
	}
}

func (r *Runner) tick(ctx context.Context) {
	// Flush buffered touches BEFORE the idle scan so freshly-touched sessions don't
	// look stale to the filter.
	r.mgr.Flush(ctx)
	r.stopDeadSessions(ctx)

	idle, err := r.mgr.ListIdle()
	if err != nil {
		r.logger.Warn("cleanup: list idle failed", "err", err)
	} else {

		for _, rec := range idle {
			r.logger.Info("cleanup: stopping idle session", "session", rec.Id)
			if err := r.mgr.Stop(ctx, rec); err != nil {
				r.logger.Warn("cleanup: stop failed", "session", rec.Id, "err", err)
			}
		}
	}

	if r.cfg.SessionRetention > 0 {
		n, err := r.mgr.PurgeTerminal(r.cfg.SessionRetention)
		if err != nil {
			r.logger.Warn("cleanup: purge terminal failed", "err", err)
		} else if n > 0 {

			r.logger.Info("cleanup: purged terminal sessions", "count", n)
		}
	}
}
