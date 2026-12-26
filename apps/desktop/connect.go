package main

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const probeTimeout = 5 * time.Second

//go:embed connect.html
var connectPage []byte

var errInvalidAddress = errors.New("invalid server address")

// newConnectHandler serves the page that picks the server, remembered in serverFile.
func newConnectHandler(serverFile string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(connectPage)
	})
	mux.HandleFunc("GET /server", func(w http.ResponseWriter, _ *http.Request) {
		saved, err := os.ReadFile(serverFile)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		_, _ = w.Write(saved)
	})
	// The address travels in the query: some webviews drop the body of requests to a custom scheme.
	mux.HandleFunc("POST /server", func(w http.ResponseWriter, r *http.Request) {
		server, err := resolveServer(r.Context(), r.URL.Query().Get("address"))
		if err != nil {
			status := http.StatusBadGateway
			if errors.Is(err, errInvalidAddress) {
				status = http.StatusBadRequest
			}
			http.Error(w, err.Error(), status)
			return
		}
		if err := saveServer(serverFile, server); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		_, _ = w.Write([]byte(server))
	})
	return mux
}

func saveServer(file, server string) error {
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return err
	}
	return os.WriteFile(file, []byte(server), 0o600)
}

// resolveServer returns the origin of the first reachable server the address can mean.
func resolveServer(ctx context.Context, address string) (string, error) {
	origins, err := candidateOrigins(address)
	if err != nil {
		return "", err
	}

	var failures []error
	for _, origin := range origins {
		err := probe(ctx, origin)
		if err == nil {
			return origin, nil
		}
		failures = append(failures, err)
	}
	return "", errors.Join(failures...)
}

// candidateOrigins tries HTTPS before HTTP when the address has no scheme.
func candidateOrigins(address string) ([]string, error) {
	address = strings.TrimSpace(address)
	schemes := []string{"https", "http"}
	if scheme, rest, found := strings.Cut(address, "://"); found {
		schemes = []string{strings.ToLower(scheme)}
		address = rest
	}

	origins := make([]string, 0, len(schemes))
	for _, scheme := range schemes {
		u, err := url.Parse(scheme + "://" + address)
		if err != nil || u.Hostname() == "" || (scheme != "https" && scheme != "http") {
			return nil, errInvalidAddress
		}
		origins = append(origins, scheme+"://"+u.Host)
	}
	return origins, nil
}

// probe accepts any answer below 500: a reverse proxy may put its own login page in front of wisp.
func probe(ctx context.Context, origin string) error {
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, origin+"/api/health", nil)
	if err != nil {
		return errInvalidAddress
	}

	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= http.StatusInternalServerError {
		return fmt.Errorf("%s: %s", origin, resp.Status)
	}
	return nil
}
