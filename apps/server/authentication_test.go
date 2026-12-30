package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"

	"github.com/KevinBonnoron/wisp/internal/api"
	"github.com/KevinBonnoron/wisp/internal/config"
	"github.com/KevinBonnoron/wisp/internal/sessions"
)

func authenticationServer(t *testing.T, allowRegistration bool) (core.App, http.Handler) {
	t.Helper()
	app := core.NewBaseApp(core.BaseAppConfig{DataDir: t.TempDir()})
	if err := app.Bootstrap(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.ClearBootstrap() })
	if err := app.RunAllMigrations(); err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{DataRoot: t.TempDir(), AllowRegistration: allowRegistration}
	registerUserHooks(app, cfg)
	r, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	api.Register(&core.ServeEvent{App: app, Router: r}, cfg, &sessions.Manager{}, nil, nil, nil, nil, nil, nil)
	mux, err := r.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	return app, mux
}

func oidcTestProvider(t *testing.T) *httptest.Server {
	t.Helper()
	pub, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	r := http.NewServeMux()
	s := httptest.NewTLSServer(r)
	t.Cleanup(s.Close)
	original := http.DefaultTransport
	http.DefaultTransport = s.Client().Transport
	t.Cleanup(func() { http.DefaultTransport = original })
	r.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"issuer": s.URL, "authorization_endpoint": s.URL + "/authorize", "token_endpoint": s.URL + "/token", "jwks_uri": s.URL + "/keys"})
	})
	r.HandleFunc("GET /second/.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"issuer": s.URL + "/second", "authorization_endpoint": s.URL + "/authorize", "token_endpoint": s.URL + "/token", "userinfo_endpoint": s.URL + "/userinfo"})
	})
	r.HandleFunc("GET /userinfo", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer provider-only-access-token" {
			w.WriteHeader(401)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"sub": "admin", "email": "admin@example.org", "email_verified": true})
	})
	r.HandleFunc("GET /keys", func(w http.ResponseWriter, _ *http.Request) {
		json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{"kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "kid": "test", "x": base64.RawURLEncoding.EncodeToString(pub)}}})
	})
	r.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		id, secret, _ := r.BasicAuth()
		if id != "wisp" || secret != "test-client-secret" || r.FormValue("code_verifier") == "" {
			w.WriteHeader(401)
			return
		}
		code := r.FormValue("code")
		claims := jwt.MapClaims{"iss": s.URL, "sub": code, "aud": id, "exp": time.Now().Add(time.Minute).Unix(), "iat": time.Now().Unix(), "email_verified": true, "email": code + "@example.org", "name": "Player", "groups": []string{"admin"}}
		switch code {
		case "different-subject":
			claims["email"] = "admin@example.org"
		case "unverified":
			claims["email_verified"] = false
		case "other-issuer":
			claims["iss"] = "https://other.invalid"
		case "other-client":
			claims["aud"] = "other"
		case "missing-exp":
			delete(claims, "exp")
		}
		token := jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims)
		token.Header["kid"] = "test"
		signingKey := key
		if code == "wrong-key" {
			_, signingKey, _ = ed25519.GenerateKey(rand.Reader)
		}
		raw, err := token.SignedString(signingKey)
		if err != nil {
			t.Error(err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"access_token": "provider-only-access-token", "id_token": raw, "token_type": "Bearer"})
	})
	return s
}

func TestAuthenticationModes(t *testing.T) {
	t.Run("open", func(t *testing.T) { testOIDCProfiles(t, true) })
	t.Run("closed", func(t *testing.T) { testOIDCProfiles(t, false) })
}

func testOIDCProfiles(t *testing.T, allowRegistration bool) {
	app, mux := authenticationServer(t, allowRegistration)
	provider := oidcTestProvider(t)
	const (
		adminPath    = "/api/admin/authentication"
		statusPath   = "/api/registration-status"
		usersPath    = "/api/collections/users/records"
		passwordPath = "/api/collections/users/auth-with-password"
		oauthPath    = "/api/collections/users/auth-with-oauth2"
	)
	request := func(method, path, token string, body any, want int) map[string]any {
		t.Helper()
		data, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(method, path, bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", token)
		resp := httptest.NewRecorder()
		mux.ServeHTTP(resp, req)
		if strings.Contains(resp.Body.String(), "test-client-secret") || strings.Contains(resp.Body.String(), "provider-only-access-token") {
			t.Fatal("provider credentials in response")
		}
		if resp.Code != want {
			t.Fatalf("%s %s: got %d instead of %d: %s", method, path, resp.Code, want, resp.Body.String())
		}
		var result map[string]any
		if err := json.Unmarshal(resp.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	login := func(slot, code, token string, data map[string]any, want int) map[string]any {
		t.Helper()
		return request("POST", oauthPath, token, map[string]any{"code": code, "provider": slot, "codeVerifier": "verifier", "redirectURL": "https://wisp.example.org/api/oauth2-redirect", "createData": data}, want)
	}
	denied := func(result map[string]any, reason string) {
		t.Helper()
		if !strings.Contains(strings.ToLower(result["message"].(string)), "oidc_"+reason) {
			t.Fatalf("expected %q: %v", reason, result)
		}
	}
	status := request("GET", statusPath, "", nil, 200)
	if status["passwordEnabled"] != true || status["canRegister"] != true {
		t.Fatal(status)
	}
	account := map[string]string{"email": "admin@example.org", "password": "test-password", "passwordConfirm": "test-password"}
	admin := request("POST", usersPath, "", account, 200)
	password := map[string]string{"identity": account["email"], "password": account["password"]}
	token := request("POST", passwordPath, "", password, 200)["token"].(string)
	request("GET", adminPath, "", nil, 401)
	login("oidc", "admin", "", nil, 403)
	const primary = adminPath + "/oidc"
	enablePassword := map[string]bool{"passwordEnabled": true}
	disablePassword := map[string]bool{"passwordEnabled": false}
	request("PUT", adminPath, token, disablePassword, 400)
	settings := map[string]string{"clientId": "wisp", "clientSecret": "test-client-secret", "displayName": "Company"}
	for _, issuer := range []string{"http://example.org", provider.URL + "/missing", provider.URL + "/", provider.URL + "?query"} {
		settings["issuer"] = issuer
		request("PUT", primary, token, settings, 400)
	}
	settings["issuer"] = provider.URL
	request("PUT", adminPath+"/oidc4", token, settings, 400)
	request("PUT", primary, token, settings, 200)
	settings["clientSecret"] = ""
	status = request("GET", statusPath, "", nil, 200)
	choice := status["providers"].([]any)[0].(map[string]any)
	if status["canRegister"] != allowRegistration || choice["name"] != "oidc" || choice["displayName"] != "Company" || choice["issuer"] != nil || choice["clientId"] != nil {
		t.Fatal(status)
	}
	request("PUT", adminPath, token, disablePassword, 400)
	selected := map[string]any{"profileId": admin["id"]}
	signup := map[string]any{"register": true, "role": "admin", "email": "admin@example.org"}
	denied(login("oidc", "admin", "", signup, 403), "account_exists")
	denied(login("oidc", "player", "", selected, 403), "profile_mismatch")
	denied(login("oidc", "player", token, nil, 403), "profile_mismatch")
	denied(login("oidc", "unverified", "", signup, 403), "email_unverified")
	for _, code := range []string{"other-issuer", "wrong-key", "other-client"} {
		login("oidc", code, "", signup, 400)
	}
	login("oidc", "missing-exp", "", signup, 403)
	if count, err := app.CountRecords("users"); err != nil || count != 1 {
		t.Fatalf("rejected identities created users: %d %v", count, err)
	}
	linked := login("oidc", "admin", token, nil, 200)
	if linked["record"].(map[string]any)["id"] != admin["id"] {
		t.Fatal("admin account not linked")
	}
	token = linked["token"].(string)
	login("oidc", "admin", "", selected, 200)
	denied(login("oidc", "different-subject", token, nil, 403), "already_linked")
	denied(login("oidc", "different-subject", "", selected, 403), "already_linked")
	request("POST", passwordPath, "", password, 200)
	local := map[string]string{"email": "existing@example.org", "name": "Local player", "password": "old-password", "passwordConfirm": "old-password"}
	existing := request("POST", usersPath, token, local, 200)
	credentials := map[string]string{"identity": local["email"], "password": local["password"]}
	oldToken := request("POST", passwordPath, "", credentials, 200)["token"].(string)
	target := map[string]any{"profileId": existing["id"], "role": "admin", "email": account["email"]}
	denied(login("oidc", "existing", "", selected, 403), "profile_mismatch")
	denied(login("oidc", "unverified", "", target, 403), "email_unverified")
	request("POST", passwordPath, "", credentials, 200)
	auto := login("oidc", "existing", "", target, 200)["record"].(map[string]any)
	if auto["id"] != existing["id"] || auto["verified"] != true || auto["name"] != local["name"] || auto["role"] != "player" {
		t.Fatal("automatic association changed the profile", auto)
	}
	request("POST", passwordPath, "", credentials, 400)
	if _, err := app.FindAuthRecordByToken(oldToken, core.TokenTypeAuth); err == nil {
		t.Fatal("previous unverified session still valid")
	}
	if got := login("oidc", "existing", "", target, 200)["record"].(map[string]any); got["id"] != existing["id"] {
		t.Fatal("returning identity changed profiles")
	}
	if allowRegistration {
		denied(login("oidc", "player", "", nil, 403), "profile_missing")
		player := login("oidc", "player", "", signup, 200)
		record := player["record"].(map[string]any)
		if record["role"] != "player" || record["email"] != "player@example.org" || record["verified"] != true {
			t.Fatal(record)
		}
		denied(login("oidc", "player", "", signup, 403), "account_exists")
		denied(login("oidc", "player", "", selected, 403), "profile_mismatch")
		result := login("oidc", "player", "", map[string]any{"profileId": record["id"]}, 200)
		if result["record"].(map[string]any)["id"] != record["id"] {
			t.Fatal("selected profile changed")
		}
		request("GET", adminPath, player["token"].(string), nil, 403)
		request("PUT", primary, player["token"].(string), settings, 403)
	} else {
		denied(login("oidc", "player", "", signup, 403), "registration_closed")
	}
	settings["clientId"] = "other"
	request("PUT", primary, token, settings, 400)
	settings["clientId"] = "wisp"
	settings["displayName"] = "Work"
	request("PUT", primary, token, settings, 200)
	request("PUT", adminPath, token, disablePassword, 400)
	second := map[string]string{"clientId": "wisp", "clientSecret": "test-client-secret", "issuer": provider.URL + "/second/.well-known/openid-configuration", "displayName": "Second"}
	request("PUT", primary+"2", token, second, 200)
	autoAdmin := login("oidc2", "admin", "", selected, 200)["record"].(map[string]any)
	if autoAdmin["id"] != admin["id"] || autoAdmin["role"] != "admin" {
		t.Fatal("administrator access not preserved", autoAdmin)
	}
	request("POST", passwordPath, "", password, 200)
	manual := map[string]string{"clientId": "wisp", "clientSecret": "test-client-secret", "authURL": provider.URL + "/authorize", "tokenURL": provider.URL + "/token", "userInfoURL": "http://example.org", "displayName": "Manual"}
	request("PUT", primary+"3", token, manual, 400)
	manual["userInfoURL"] = provider.URL + "/userinfo"
	three := request("PUT", primary+"3", token, manual, 200)
	if len(three["providers"].([]any)) != 3 || three["canDisablePassword"] != true {
		t.Fatal(three)
	}
	login("oidc3", "admin", token, nil, 200)
	request("DELETE", primary+"3", token, nil, 200)
	local["email"] = "direct@example.org"
	direct := request("POST", usersPath, token, local, 200)
	request("PUT", adminPath, token, disablePassword, 200)
	if got := login("oidc", "direct", "", nil, 200)["record"].(map[string]any); got["id"] != direct["id"] {
		t.Fatal("direct sign-in did not reuse the existing profile")
	}
	request("DELETE", primary+"2", token, nil, 400)
	request("POST", passwordPath, "", password, 403)
	request("POST", usersPath, "", account, 403)
	links := request("GET", "/api/collections/_externalAuths/records", token, nil, 200)["items"].([]any)
	if len(links) != 2 {
		t.Fatal("removing one provider must remove only its links")
	}
	linkID := links[0].(map[string]any)["id"].(string)
	request("DELETE", "/api/collections/_externalAuths/records/"+linkID, token, nil, 403)
	if got := request("GET", usersPath, "", nil, 200); got["totalItems"] != float64(0) {
		t.Fatal("public profile list without passwords")
	}
	token = login("oidc2", "admin", "", nil, 200)["token"].(string)
	if allowRegistration {
		login("oidc", "newplayer", "", nil, 200)
	} else {
		denied(login("oidc", "newplayer", "", nil, 403), "registration_closed")
	}
	provider.Close()
	request("PUT", adminPath, token, enablePassword, 200)
	request("POST", passwordPath, "", password, 200)
	request("DELETE", primary+"2", token, nil, 200)
	request("PUT", adminPath, token, disablePassword, 400)
	request("DELETE", primary, token, nil, 200)
	login("oidc", "admin", "", nil, 403)
}
