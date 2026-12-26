package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/security"
	"github.com/pocketbase/pocketbase/tools/types"
	"github.com/spf13/cast"

	"github.com/KevinBonnoron/wisp/internal/config"
)

type loginProvider struct {
	Name        string `json:"name"`
	DisplayName string `json:"displayName"`
}

type oidcEndpoints struct {
	AuthURL     string `json:"authURL"`
	TokenURL    string `json:"tokenURL"`
	UserInfoURL string `json:"userInfoURL"`
}

type providerSettings struct {
	loginProvider
	oidcEndpoints
	Issuer   string `json:"issuer"`
	ClientID string `json:"clientId"`
	Linked   bool   `json:"linked"`
	Verified bool   `json:"verified"`
}

type authenticationSettings struct {
	PasswordEnabled    bool               `json:"passwordEnabled"`
	CanDisablePassword bool               `json:"canDisablePassword"`
	Providers          []providerSettings `json:"providers"`
}

func registerAuthentication(se *core.ServeEvent, cfg config.Config) {
	se.App.OnRecordAuthWithOAuth2Request("users").BindFunc(func(e *core.RecordAuthWithOAuth2RequestEvent) error {
		return oidcLogin(e, cfg.AllowRegistration)
	})
	se.App.OnRecordDeleteRequest(core.CollectionNameExternalAuths).BindFunc(func(e *core.RecordRequestEvent) error {
		if !e.HasSuperuserAuth() && e.Auth != nil && e.Auth.Collection().Name == "users" && !e.Auth.Collection().PasswordAuth.Enabled {
			return e.ForbiddenError("cannot unlink the only sign-in method", nil)
		}
		return e.Next()
	})
	se.Router.GET("/api/registration-status", func(e *core.RequestEvent) error {
		users, err := e.App.FindCachedCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		canRegister := cfg.AllowRegistration
		if !canRegister {
			total, err := e.App.CountRecords(users)
			if err != nil {
				return err
			}
			canRegister = total == 0
		}
		providers := []loginProvider{}
		if users.OAuth2.Enabled {
			for _, p := range users.OAuth2.Providers {
				providers = append(providers, loginProvider{p.Name, p.DisplayName})
			}
		}
		e.Response.Header().Set("Cache-Control", "no-store")
		return e.JSON(http.StatusOK, map[string]any{"canRegister": canRegister, "passwordEnabled": users.PasswordAuth.Enabled, "providers": providers})
	})
	admin := se.Router.Group("/api/admin/authentication").Bind(apis.RequireAuth("users"), apis.BodyLimit(16<<10))
	admin.GET("", adminAuthentication)
	admin.PUT("", adminAuthentication)
	admin.PUT("/{provider}", adminAuthentication)
	admin.DELETE("/{provider}", adminAuthentication)
}

func providerIssuer(p core.OAuth2ProviderConfig) string {
	if issuers := cast.ToStringSlice(p.Extra["issuers"]); len(issuers) == 1 {
		return issuers[0]
	}
	return ""
}

func providerLinks(users *core.Collection, name string) dbx.HashExp {
	return dbx.HashExp{"collectionRef": users.Id, "provider": name}
}

func readAuthentication(app core.App, users *core.Collection, actor string) (authenticationSettings, error) {
	s := authenticationSettings{PasswordEnabled: users.PasswordAuth.Enabled, Providers: []providerSettings{}}
	for _, p := range users.OAuth2.Providers {
		count, err := app.CountRecords(core.CollectionNameExternalAuths, providerLinks(users, p.Name))
		if err != nil {
			return s, err
		}
		verified := users.OAuth2.Enabled && verifiedAdmin(app, users, p, actor)
		s.CanDisablePassword = s.CanDisablePassword || verified
		s.Providers = append(s.Providers, providerSettings{
			loginProvider: loginProvider{p.Name, p.DisplayName}, oidcEndpoints: oidcEndpoints{p.AuthURL, p.TokenURL, p.UserInfoURL},
			Issuer: providerIssuer(p), ClientID: p.ClientId, Linked: count > 0, Verified: verified,
		})
	}
	return s, nil
}

func adminAuthentication(e *core.RequestEvent) error {
	if e.Auth.GetString("role") != "admin" {
		return e.ForbiddenError("admin role required", nil)
	}
	e.Response.Header().Set("Cache-Control", "no-store")
	name := e.Request.PathValue("provider")
	if name != "" && !isOIDC(name) {
		return e.BadRequestError("unknown provider", nil)
	}
	var input struct {
		PasswordEnabled *bool  `json:"passwordEnabled"`
		DisplayName     string `json:"displayName"`
		Issuer          string `json:"issuer"`
		ClientID        string `json:"clientId"`
		ClientSecret    string `json:"clientSecret"`
		oidcEndpoints
	}
	var next core.OAuth2ProviderConfig
	if e.Request.Method == http.MethodPut {
		if err := e.BindBody(&input); err != nil {
			return e.BadRequestError("invalid authentication settings", nil)
		}
		if name == "" {
			if input.PasswordEnabled == nil {
				return e.BadRequestError("passwordEnabled is required", nil)
			}
		} else {
			next = core.OAuth2ProviderConfig{Name: name, DisplayName: strings.TrimSpace(input.DisplayName), ClientId: strings.TrimSpace(input.ClientID), ClientSecret: input.ClientSecret, PKCE: types.Pointer(true)}
			if next.DisplayName == "" || next.ClientId == "" {
				return e.BadRequestError("display name and client ID are required", nil)
			}
			if err := input.oidcEndpoints.configure(e.Request.Context(), &next, strings.TrimSpace(input.Issuer)); err != nil {
				return e.BadRequestError("invalid OpenID Connect configuration", nil)
			}
		}
	}
	var settings authenticationSettings
	err := e.App.RunInTransaction(func(tx core.App) error {
		users, err := tx.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		if e.Request.Method != http.MethodGet {
			if name == "" {
				if !*input.PasswordEnabled {
					current, err := readAuthentication(tx, users, e.Auth.Id)
					if err != nil {
						return err
					}
					if !current.CanDisablePassword {
						return e.BadRequestError("verify administrator access first", nil)
					}
				}
				users.PasswordAuth.Enabled = *input.PasswordEnabled
				rule := ""
				if !users.PasswordAuth.Enabled {
					rule = "@request.auth.id != ''"
				}
				users.ListRule, users.ViewRule = types.Pointer(rule), types.Pointer(rule)
			} else if err := updateProvider(tx, users, name, next); err != nil {
				return err
			}
			if err := tx.Save(users); err != nil {
				return e.BadRequestError("cannot save authentication settings", nil)
			}
		}
		settings, err = readAuthentication(tx, users, e.Auth.Id)
		return err
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, settings)
}

func updateProvider(tx core.App, users *core.Collection, name string, next core.OAuth2ProviderConfig) error {
	if !users.PasswordAuth.Enabled {
		return apis.NewBadRequestError("enable passwords before editing providers", nil)
	}
	providers := users.OAuth2.Providers
	i := slices.IndexFunc(providers, func(p core.OAuth2ProviderConfig) bool { return p.Name == name })
	if next.Name == "" {
		if i < 0 {
			return apis.NewNotFoundError("provider not found", nil)
		}
		if _, err := tx.DB().Delete(core.CollectionNameExternalAuths, providerLinks(users, name)).Execute(); err != nil {
			return err
		}
		users.OAuth2.Providers = slices.Delete(providers, i, i+1)
		users.OAuth2.Enabled = users.OAuth2.Enabled && len(users.OAuth2.Providers) > 0
		return nil
	}
	if i >= 0 {
		old := providers[i]
		if old.ClientId == next.ClientId && providerIssuer(old) == providerIssuer(next) && old.AuthURL == next.AuthURL && old.TokenURL == next.TokenURL && old.UserInfoURL == next.UserInfoURL && old.Extra["jwksURL"] == next.Extra["jwksURL"] {
			if next.ClientSecret == "" {
				next.ClientSecret = old.ClientSecret
			}
		} else {
			count, err := tx.CountRecords(core.CollectionNameExternalAuths, providerLinks(users, name))
			if err != nil {
				return err
			}
			if count > 0 {
				return apis.NewBadRequestError("disconnect the linked provider before changing its identity", nil)
			}
		}
	} else if !users.OAuth2.Enabled && len(providers) > 0 {
		return apis.NewBadRequestError("remove or enable the saved provider first", nil)
	}
	if strings.TrimSpace(next.ClientSecret) == "" {
		return apis.NewBadRequestError("client secret required", nil)
	}
	if i < 0 {
		users.OAuth2.Providers = append(providers, next)
	} else {
		providers[i] = next
	}
	users.OAuth2.Enabled = true
	return nil
}

func secureEndpoint(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && !strings.Contains(raw, "#")
}

func (endpoints oidcEndpoints) configure(ctx context.Context, p *core.OAuth2ProviderConfig, issuer string) error {
	const suffix = "/.well-known/openid-configuration"
	if strings.HasSuffix(issuer, suffix+"/") {
		issuer = strings.TrimSuffix(issuer, "/")
	}
	issuer, document := strings.CutSuffix(issuer, suffix)
	invalid := errors.New("invalid issuer metadata")
	p.Extra = map[string]any{"revision": security.RandomString(32)}
	if endpoints == (oidcEndpoints{}) {
		if !secureEndpoint(issuer) || strings.Contains(issuer, "?") {
			return invalid
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimSuffix(issuer, "/")+suffix, nil)
		if err != nil {
			return err
		}
		client := http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		resp, err := client.Do(req)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		var doc struct {
			Issuer        string `json:"issuer"`
			Authorization string `json:"authorization_endpoint"`
			Token         string `json:"token_endpoint"`
			UserInfo      string `json:"userinfo_endpoint"`
			JWKS          string `json:"jwks_uri"`
		}
		if resp.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&doc) != nil || (doc.Issuer != issuer && !(document && doc.Issuer == issuer+"/")) {
			return invalid
		}
		endpoints = oidcEndpoints{doc.Authorization, doc.Token, doc.UserInfo}
		p.Extra["issuers"] = []string{doc.Issuer}
		if doc.UserInfo == "" && secureEndpoint(doc.JWKS) {
			p.Extra["jwksURL"] = doc.JWKS
		}
	}
	if !secureEndpoint(endpoints.AuthURL) || !secureEndpoint(endpoints.TokenURL) || (p.Extra["jwksURL"] == nil && !secureEndpoint(endpoints.UserInfoURL)) {
		return invalid
	}
	p.AuthURL, p.TokenURL, p.UserInfoURL = endpoints.AuthURL, endpoints.TokenURL, endpoints.UserInfoURL
	return nil
}
