package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/mods"
)

func TestModSourceFailureBeforeInstall(t *testing.T) {
	var logs bytes.Buffer
	original := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(original) })

	e := &core.RequestEvent{}
	e.Request = httptest.NewRequest("POST", "/api/shortcuts/game/mods?private=query", nil)
	err := modsError(e, fmt.Errorf("%w: upstream: HTTP 429", mods.ErrSource), "mod", 42, "file", 17)
	for _, field := range []string{"POST", "/api/shortcuts/game/mods", "HTTP 429", "mod=42", "file=17"} {
		if !strings.Contains(logs.String(), field) {
			t.Errorf("missing %q in %s", field, logs.String())
		}
	}
	if strings.Contains(logs.String(), "private") {
		t.Fatal("logged the query string")
	}
	body, marshalErr := json.Marshal(err)
	if marshalErr != nil || !bytes.Contains(body, []byte(`"status":502`)) || bytes.Contains(body, []byte("upstream")) {
		t.Fatalf("unexpected public error: %s (%v)", body, marshalErr)
	}
}
