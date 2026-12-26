package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func request(h http.Handler, method, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))
	return rec
}

func TestCandidateOrigins(t *testing.T) {
	for address, want := range map[string][]string{
		"wisp.example.com":                 {"https://wisp.example.com", "http://wisp.example.com"},
		" 192.168.1.10:8080 ":              {"https://192.168.1.10:8080", "http://192.168.1.10:8080"},
		"HTTPS://wisp.example.com/login?a": {"https://wisp.example.com"},
		"http://[::1]:8080/":               {"http://[::1]:8080"},
		"":                                 nil,
		"https://":                         nil,
		"file:///etc/passwd":               nil,
		"javascript://alert":               nil,
	} {
		got, err := candidateOrigins(address)
		if !slices.Equal(got, want) || (err == nil) != (want != nil) {
			t.Errorf("candidateOrigins(%q) = %v, %v; want %v", address, got, err, want)
		}
	}
}

func TestConnectRemembersReachableServer(t *testing.T) {
	status := http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) }))
	defer server.Close()

	h := newConnectHandler(filepath.Join(t.TempDir(), "wisp", "server"))
	if rec := request(h, http.MethodGet, "/server"); rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Fatalf("first run: %d %q", rec.Code, rec.Body)
	}

	// No scheme: HTTPS fails against this plain server, HTTP answers.
	address := url.QueryEscape(strings.TrimPrefix(server.URL, "http://"))
	if rec := request(h, http.MethodPost, "/server?address="+address); rec.Code != http.StatusOK || rec.Body.String() != server.URL {
		t.Fatalf("connect: %d %q", rec.Code, rec.Body)
	}

	status = http.StatusBadGateway
	if rec := request(h, http.MethodPost, "/server?address="+address); rec.Code != http.StatusBadGateway {
		t.Fatalf("server down behind its proxy: %d %q", rec.Code, rec.Body)
	}
	if rec := request(h, http.MethodPost, "/server?address=ftp%3A%2F%2Fx"); rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid address: %d %q", rec.Code, rec.Body)
	}
	if rec := request(h, http.MethodGet, "/server"); rec.Body.String() != server.URL {
		t.Fatalf("a failed attempt replaced the saved server: %q", rec.Body)
	}
}
