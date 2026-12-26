package static

import (
	"errors"
	"io/fs"
	"net/http"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

func Mount(se *core.ServeEvent, spa fs.FS) error {
	if spa == nil {
		mountNoSPA(se)
		return nil
	}

	if _, err := fs.Stat(spa, "index.html"); err != nil {
		mountNoSPA(se)
		return nil
	}

	fileServer := http.FileServer(http.FS(spa))
	// Any() instead of GET() so this catch-all's method scope matches /s/{sessionId}/{path...} —
	// Go's ServeMux refuses to coexist patterns where one is more specific in path and the
	// other in method.
	se.Router.Any("/{path...}", func(e *core.RequestEvent) error {
		p := strings.TrimPrefix(e.Request.URL.Path, "/")
		if p == "" {
			p = "index.html"
		}

		if _, err := fs.Stat(spa, p); errors.Is(err, fs.ErrNotExist) {
			e.Request.URL.Path = "/"
		}

		fileServer.ServeHTTP(e.Response, e.Request)
		return nil
	})
	return nil
}

func mountNoSPA(se *core.ServeEvent) {
	se.Router.Any("/{path...}", func(e *core.RequestEvent) error {
		path := e.Request.PathValue("path")
		if strings.HasPrefix(path, "api/") || strings.HasPrefix(path, "_/") || strings.HasPrefix(path, "s/") {
			return e.NotFoundError("not found", nil)
		}

		e.Response.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = e.Response.Write([]byte(noSPAHTML))
		return nil
	})
}

const noSPAHTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>wisp</title>
<style>body{font-family:system-ui;background:#0b0b0d;color:#eee;padding:2rem;max-width:48rem;margin:0 auto}code{background:#1a1a1f;padding:.15rem .35rem;border-radius:.3rem}</style>
</head><body>
<h1>wisp</h1>
<p>The SPA hasn't been embedded into this binary.</p>
<p>For development, run <code>task dev</code> and open <code>http://localhost:5173</code>.</p>
<p>For production, build the binary with <code>task server:build</code>.</p>
</body></html>`
