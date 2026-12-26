package proxy

import (
	"net/http/httptest"
	"testing"
)

func TestSessionReturn(t *testing.T) {
	for from, want := range map[string]string{
		"apps":          "/apps",
		"library":       "/library",
		"":              "/",
		"//example.org": "/",
		"../admin":      "/",
	} {
		r := httptest.NewRequest("GET", "/s/test/?wispFrom="+from+"&other=keep", nil)
		if got := launcherPath(r); got != want {
			t.Errorf("return from %q: got %q, want %q", from, got, want)
		}
		enforceUpstreamQuery(r, participantContext{})
		if got := r.URL.RawQuery; got != "other=keep" {
			t.Errorf("unexpected upstream parameters: %s", got)
		}
	}
}

func TestGuestMayRequest(t *testing.T) {
	for upstreamPath, want := range map[string]bool{
		"":                         true,
		"assets/index.js":          true,
		"api/websockets":           true,
		"api/webrtc/signaling":     true,
		"api/turn":                 true,
		"api":                      false,
		"api/files/":               false,
		"api/files/secret.txt":     false,
		"api/upload":               false,
		"api/screenshot":           false,
		"api/websockets/../upload": false,
		"/api/upload":              false,
		"assets/../api/upload":     false,
		"files/":                   false,
	} {
		if got := guestMayRequest(upstreamPath); got != want {
			t.Errorf("guestMayRequest(%q) = %v, want %v", upstreamPath, got, want)
		}
	}
}
