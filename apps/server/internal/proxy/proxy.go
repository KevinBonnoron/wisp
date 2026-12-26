package proxy

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/participants"
	"github.com/KevinBonnoron/wisp/internal/sessions"
)

//go:embed inject.js
var injectJS []byte

// Path the injected <script src> points at, also the path served by InjectScriptHandler.
const InjectScriptPath = "/wisp-inject.js"

// Strips Selkies' bundled manifest <link>. The session URL is ephemeral, so we
// don't want the browser to offer "Install as PWA" — a home-screen shortcut
// pointing at a session id that no longer exists would just 404 on launch.
var manifestLinkRe = regexp.MustCompile(`(?i)<link[^>]*\brel\s*=\s*["']?manifest["']?[^>]*>`)

const participantCookieName = "wisp_participant"

// While a proxied WebSocket is open, refresh Touch() on this interval so the
// idle sweep doesn't reap an actively-streaming session. Selkies pipes video +
// input over a single WS that holds open for the whole session, so the initial
// upgrade is the only HTTP request that would otherwise reach the proxy.
const wsTouchInterval = time.Minute

// Fallback page when someone hits /s/<id>/ before the launcher has flipped the session
// to ready (typically a deep-link or refresh during boot). The SPA's launching overlay
// is the primary UX; this only kicks in when the SPA is bypassed.
const waitingHTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Starting…</title>
<meta http-equiv="refresh" content="2">
<style>body{font-family:system-ui;background:#0b0b0d;color:#eee;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}div{text-align:center}h1{font-weight:600;font-size:1.4rem}p{opacity:.6}</style>
</head><body><div><h1>Starting your session…</h1><p>This usually takes a few seconds.</p></div></body></html>`

// Only WebRTC needs a playback gesture. The WebSocket client shows the same
// button during teardown, when it can no longer resume anything.
const selkiesCSS = `<style>
.dashboard-overlay-container,.toggle-handle,.sidebar,#videoCanvas ~ #playButton{display:none!important}
.video-container #stream ~ #playButton{width:56px;height:56px;padding:0;border-radius:50%;font-size:0;background:rgba(15,15,20,.75);border:1px solid rgba(255,255,255,.35)}
.video-container #stream ~ #playButton::before{content:"";display:block;margin:auto;transform:translateX(2px);border-left:16px solid white;border-block:10px solid transparent;width:0}
</style>`

// Injected into every text/html response we proxy through. Pulls inject.js
// (mounts the HUD iframe, relays messages, remaps input, bounces to /
// on WebSocket disconnect). Served by InjectScriptHandler at InjectScriptPath.
var injectScriptTag = []byte(`<script src="` + InjectScriptPath + `"></script>`)

// InjectScriptHandler serves inject.js, the bundle referenced by the
// <script src> tag injected into every proxied Selkies page.
func InjectScriptHandler() func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		e.Response.Header().Set("Content-Type", "application/javascript; charset=utf-8")
		// Re-validate every load so dev edits and prod redeploys ship immediately.
		// The file is ~15 KB embedded; we'd need a content hash in the URL to safely
		// long-cache it, which isn't worth the indirection.
		e.Response.Header().Set("Cache-Control", "no-cache")
		_, _ = e.Response.Write(injectJS)
		return nil
	}
}

// Handler must be bound to a path declaring {sessionId} and {path...} captures.
func Handler(mgr *sessions.Manager, pmgr *participants.Manager, preg *participants.Registry) func(*core.RequestEvent) error {
	return func(e *core.RequestEvent) error {
		sessionID := e.Request.PathValue("sessionId")
		if sessionID == "" {
			http.Redirect(e.Response, e.Request, "/", http.StatusFound)
			return nil
		}

		// Selkies' bundle hardcodes `fetch("manifest.json")` to set the tab title.
		// We strip <link rel="manifest"> from the HTML so the browser won't offer
		// "Install as PWA" (the URL is ephemeral), but we still answer the fetch
		// with a minimal JSON so the title can be set and the console stays clean.
		if isManifestRequest(e.Request.URL.Path) {
			serveManifest(e, mgr, sessionID)
			return nil
		}

		rec, err := mgr.LoadActive(sessionID)
		if err != nil {
			return e.InternalServerError("load session", err)
		}

		if rec == nil {
			http.Redirect(e.Response, e.Request, launcherPath(e.Request), http.StatusFound)
			return nil
		}

		pctx := participantContext{}
		if !isOwner(e.Request, mgr, sessionID) {
			pctx = resolveParticipantContext(e.Request, pmgr, sessionID)
			if pctx.participantID == "" {
				clearParticipantCookie(e.Response, sessionID)
				if e.Request.PathValue("path") == "" && !isWebSocketUpgrade(e.Request) {
					http.Redirect(e.Response, e.Request, launcherPath(e.Request), http.StatusFound)
					return nil
				}

				return e.ForbiddenError("not your session", nil)
			}
		}

		if rec.GetString("status") == "starting" {
			e.Response.Header().Set("Content-Type", "text/html; charset=utf-8")
			e.Response.WriteHeader(http.StatusServiceUnavailable)
			_, _ = e.Response.Write([]byte(waitingHTML))
			return nil
		}

		target, err := mgr.ProxyTarget(rec)
		if err != nil {
			return e.InternalServerError("resolve upstream", err)
		}

		mgr.Touch(sessionID)
		if pctx.participantID != "" {
			_ = pmgr.Touch(pctx.participantID)
		}

		upstreamPath := e.Request.PathValue("path")
		if pctx.role != "" && !guestMayRequest(upstreamPath) {
			return e.ForbiddenError("reserved to the session owner", nil)
		}

		// Strip any client-supplied role/slot before forwarding upstream — Selkies
		// builds those from the URL hash, which is user-controlled. Authoritative
		// values come from the cookie-bound participant record (or are absent for
		// the owner, granting controller).
		enforceUpstreamQuery(e.Request, pctx)

		if isWebSocketUpgrade(e.Request) {
			// Wrap the request in a cancelable context so the host can kick
			// this connection via preg.Disconnect (called from the PB hook on
			// revoke / role / slot changes). httputil.ReverseProxy honors the
			// request context — cancelling closes the proxied WS cleanly.
			ctx, cancel := context.WithCancel(e.Request.Context())
			defer cancel()
			e.Request = e.Request.WithContext(ctx)

			untrack := preg.Track(pctx.participantID, cancel)
			defer untrack()

			stop := make(chan struct{})
			go keepTouching(mgr, pmgr, sessionID, pctx.participantID, stop)
			defer close(stop)
		}

		rp := newReverseProxy(target)
		if upstreamPath == "" || upstreamPath == "index.html" {
			// The upstream's validators ignore what we inject, role included.
			e.Request.Header.Del("If-None-Match")
			e.Request.Header.Del("If-Modified-Since")
			rp.ModifyResponse = injectHTMLAddons(pctx)
		}
		rp.ServeHTTP(e.Response, e.Request)
		return nil
	}
}

// guestAPIPaths is what a guest's page needs of Selkies' API. The rest of it
// (files, upload, screenshot, recording, desktop control…) trusts whoever
// reaches it: only the WebSocket honors the role we enforce.
var guestAPIPaths = []string{
	"/api/health",
	"/api/session",
	"/api/status",
	"/api/turn",
	"/api/webrtc/signaling",
	"/api/websockets",
}

func guestMayRequest(upstreamPath string) bool {
	p := path.Clean("/" + upstreamPath)
	if p == "/files" || strings.HasPrefix(p, "/files/") {
		return false
	}

	return p != "/api" && !strings.HasPrefix(p, "/api/") || slices.Contains(guestAPIPaths, p)
}

// participantContext carries the wisp-authoritative role and slot for a request.
// It is empty for the session owner, which Selkies treats as primary controller
// (no shared-mode query params, no fragment forced).
type participantContext struct {
	participantID string
	role          participants.Role
	slot          int
}

func isOwner(r *http.Request, mgr *sessions.Manager, sessionID string) bool {
	c, err := r.Cookie(sessions.OwnerCookieName)
	return err == nil && mgr.IsOwnerToken(sessionID, c.Value)
}

func clearParticipantCookie(w http.ResponseWriter, sessionID string) {
	http.SetCookie(w, &http.Cookie{
		Name:     participantCookieName,
		Path:     "/s/" + sessionID,
		MaxAge:   -1,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	})
}

// resolveParticipantContext returns an empty context unless the request carries
// the cookie of a current participant of this session.
func resolveParticipantContext(r *http.Request, pmgr *participants.Manager, sessionID string) participantContext {
	c, err := r.Cookie(participantCookieName)
	if err != nil || c.Value == "" {
		return participantContext{}
	}

	rec, err := pmgr.LookupByToken(c.Value)
	if err != nil || rec.GetString("session") != sessionID {
		return participantContext{}
	}

	return participantContext{
		participantID: rec.Id,
		role:          participants.Role(rec.GetString("role")),
		slot:          rec.GetInt("slot"),
	}
}

func launcherPath(r *http.Request) string {
	switch from := r.URL.Query().Get("wispFrom"); from {
	case "apps", "library":
		return "/" + from
	default:
		return "/"
	}
}

// enforceUpstreamQuery normalizes ?role / ?slot on the request so Selkies gets
// the wisp-validated values, regardless of what the client tried to send.
func enforceUpstreamQuery(r *http.Request, pctx participantContext) {
	q := r.URL.Query()
	q.Del("wispFrom")
	q.Del("role")
	q.Del("slot")

	switch pctx.role {
	case "":
		// Owner — Selkies default = primary controller.
	case participants.RolePlayer:
		q.Set("role", "viewer")
		if pctx.slot >= participants.MinPlayerSlot && pctx.slot <= participants.MaxPlayerSlot {
			q.Set("slot", strconv.Itoa(pctx.slot))
		}
	default:
		q.Set("role", "viewer")
	}

	r.URL.RawQuery = q.Encode()
}

func isWebSocketUpgrade(r *http.Request) bool {
	if !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		return false
	}

	for _, v := range r.Header.Values("Connection") {
		for tok := range strings.SplitSeq(v, ",") {
			if strings.EqualFold(strings.TrimSpace(tok), "upgrade") {
				return true
			}
		}
	}
	return false
}

func keepTouching(mgr *sessions.Manager, pmgr *participants.Manager, sessionID, participantID string, stop <-chan struct{}) {
	t := time.NewTicker(wsTouchInterval)
	defer t.Stop()
	for {
		select {
		case <-stop:
			return
		case <-t.C:
			mgr.Touch(sessionID)
			if participantID != "" {
				_ = pmgr.Touch(participantID)
			}
		}
	}
}

func isManifestRequest(urlPath string) bool {
	base := path.Base(urlPath)
	return base == "manifest.json" || base == "manifest.webmanifest" || base == "site.webmanifest"
}

func serveManifest(e *core.RequestEvent, mgr *sessions.Manager, sessionID string) {
	name := "wisp"
	if rec, _ := mgr.LoadActive(sessionID); rec != nil {
		if appID := rec.GetString("app"); appID != "" {
			if app, err := e.App.FindRecordById("apps", appID); err == nil {
				if n := app.GetString("name"); n != "" {
					name = n
				}
			}
		}
	}

	body, _ := json.Marshal(map[string]string{"name": name})
	e.Response.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = e.Response.Write(body)
}

func newReverseProxy(target *url.URL) *httputil.ReverseProxy {
	rp := httputil.NewSingleHostReverseProxy(target)
	// httputil.ReverseProxy handles WebSocket upgrades natively since Go 1.12.
	originalDirector := rp.Director
	rp.Director = func(r *http.Request) {
		originalDirector(r)
		r.Host = target.Host
		// Force uncompressed responses so ModifyResponse can inject into HTML
		// without having to decode gzip/br.
		r.Header.Del("Accept-Encoding")
	}
	return rp
}

func injectHTMLAddons(pctx participantContext) func(*http.Response) error {
	return func(resp *http.Response) error {
		if !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/html") {
			return nil
		}

		if enc := resp.Header.Get("Content-Encoding"); enc != "" && enc != "identity" {
			return nil
		}

		body, err := io.ReadAll(resp.Body)
		if err != nil {
			return err
		}

		_ = resp.Body.Close()
		out := manifestLinkRe.ReplaceAll(body, nil)
		// Role-driven hash setter must run BEFORE the Selkies bundle reads
		// window.location.hash, so it lands right after the opening <head>.
		out = injectAfter(out, []byte("<head>"), roleHashSetterScript(pctx))
		out = injectBefore(out, []byte("</head>"), []byte(selkiesCSS))
		out = injectBefore(out, []byte("</head>"), injectScriptTag)
		resp.Body = io.NopCloser(bytes.NewReader(out))
		resp.ContentLength = int64(len(out))
		resp.Header.Set("Content-Length", strconv.Itoa(len(out)))
		resp.Header.Del("ETag")
		resp.Header.Del("Last-Modified")
		resp.Header.Set("Cache-Control", "no-store")
		return nil
	}
}

// roleHashSetterScript builds an inline <script> that rewrites window.location.hash
// to match the wisp-validated role before Selkies' bundle reads it. The hash is
// purely a UX hint at this point — the WebSocket query is already enforced by
// the proxy — but mismatched UI state (e.g. viewer with controller overlay)
// would be confusing.
func roleHashSetterScript(pctx participantContext) []byte {
	hash := ""
	switch pctx.role {
	case participants.RolePlayer:
		if pctx.slot >= participants.MinPlayerSlot && pctx.slot <= participants.MaxPlayerSlot {
			hash = "#player" + strconv.Itoa(pctx.slot)
		} else {
			hash = "#shared"
		}
	case participants.RoleViewer:
		hash = "#shared"
	}

	// Owner (empty role) keeps whatever hash the user navigated with — allows
	// #display2 for the legitimate second-screen flow. All other roles are forced.
	payload, _ := json.Marshal(map[string]any{
		"role": string(pctx.role),
		"slot": pctx.slot,
		"hash": hash,
	})

	return []byte(`<script>(function(){var w=` + string(payload) + `;window.__wisp=w;` +
		`if(w.hash&&window.location.hash!==w.hash){history.replaceState(null,'',window.location.pathname+window.location.search+w.hash);}` +
		`})();</script>`)
}

func injectBefore(html, marker, snippet []byte) []byte {
	idx := bytes.LastIndex(bytes.ToLower(html), marker)
	if idx < 0 {
		return append(html, snippet...)
	}

	out := make([]byte, 0, len(html)+len(snippet))
	out = append(out, html[:idx]...)
	out = append(out, snippet...)
	out = append(out, html[idx:]...)
	return out
}

func injectAfter(html, marker, snippet []byte) []byte {
	idx := bytes.Index(bytes.ToLower(html), bytes.ToLower(marker))
	if idx < 0 {
		out := make([]byte, 0, len(html)+len(snippet))
		out = append(out, snippet...)
		out = append(out, html...)
		return out
	}

	insertAt := idx + len(marker)
	out := make([]byte, 0, len(html)+len(snippet))
	out = append(out, html[:insertAt]...)
	out = append(out, snippet...)
	out = append(out, html[insertAt:]...)
	return out
}
