package sessions

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"time"

	"github.com/pocketbase/pocketbase/core"
)

const (
	// ConnectionHome sends the picture through Wisp, ConnectionAway over UDP.
	ConnectionHome = "home"
	ConnectionAway = "away"

	modeWebSockets = "websockets"
	modeWebRTC     = "webrtc"
)

var selkiesClient = &http.Client{Timeout: 3 * time.Second}

func streamingMode(connection string) string {
	switch connection {
	case ConnectionAway:
		return modeWebRTC
	case ConnectionHome:
		return modeWebSockets
	}

	if os.Getenv("SELKIES_MODE") == modeWebRTC {
		return modeWebRTC
	}
	return modeWebSockets
}

// UseConnection moves a running session to the given connection, or to the server's default for
// any other value. A session has one at a time, shared by everyone in it, and keeps the one it
// has when no relay is configured.
func (m *Manager) UseConnection(ctx context.Context, rec *core.Record, connection string) error {
	target, err := m.ProxyTarget(rec)
	if err != nil {
		return err
	}

	api := target.JoinPath("s", rec.Id, "api")
	var status struct {
		CurrentMode string `json:"current_mode"`
		CanSwitch   bool   `json:"enable_dual_mode"`
	}
	if err := callSelkies(ctx, http.MethodGet, api.JoinPath("status").String(), nil, &status); err != nil {
		return err
	}

	mode := streamingMode(connection)
	if !status.CanSwitch || status.CurrentMode == mode {
		return nil
	}

	return callSelkies(ctx, http.MethodPost, api.JoinPath("switch").String(), map[string]string{"mode": mode}, nil)
}

func callSelkies(ctx context.Context, method, url string, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, method, url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := selkiesClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("selkies answered %s to %s", resp.Status, url)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(out)
}
