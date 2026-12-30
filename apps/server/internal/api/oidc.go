package api

import (
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func isOIDC(name string) bool {
	return name == "oidc" || name == "oidc2" || name == "oidc3"
}

type adminProof struct {
	revision string
	identity string
	expires  time.Time
}

func proofKey(id, provider string) string {
	return "wisp:oidc:verified:" + id + ":" + provider
}

func verifiedAdmin(app core.App, users *core.Collection, p core.OAuth2ProviderConfig, id string) bool {
	proof, ok := app.Store().Get(proofKey(id, p.Name)).(adminProof)
	if !ok || proof.revision != p.Extra["revision"] || time.Now().After(proof.expires) {
		return false
	}
	links := providerLinks(users, p.Name)
	links["recordRef"], links["providerId"] = id, proof.identity
	_, err := app.FindFirstExternalAuthByExpr(links)
	return err == nil
}

func oidcLogin(e *core.RecordAuthWithOAuth2RequestEvent, allowRegistration bool) error {
	profile := e.OAuth2User
	revision, _ := e.ProviderClient.Extra()["revision"].(string)
	if !isOIDC(e.ProviderName) || revision == "" || strings.TrimSpace(profile.Id) == "" || strings.TrimSpace(profile.Email) == "" {
		return e.ForbiddenError("oidc_email_unverified", nil)
	}
	provider, _ := e.Collection.OAuth2.GetProviderConfig(e.ProviderName)
	issuer := providerIssuer(provider)
	if provider.UserInfoURL == "" && (issuer == "" || provider.Extra["jwksURL"] == nil || profile.RawUser["iss"] != issuer || profile.RawUser["exp"] == nil) {
		return e.ForbiddenError("oidc_invalid_identity", nil)
	}
	if issuer == "" {
		issuer = provider.UserInfoURL
	}
	identity := fmt.Sprintf("%x", sha256.Sum256([]byte(issuer+"\x00"+profile.Id)))
	selected, _ := e.CreateData["profileId"].(string)
	register := e.CreateData["register"] == true
	var user *core.Record
	err := e.App.RunInTransaction(func(tx core.App) error {
		users, err := tx.FindCollectionByNameOrId("users")
		if err != nil {
			return err
		}
		current, _ := users.OAuth2.GetProviderConfig(e.ProviderName)
		if !users.OAuth2.Enabled || current.Extra["revision"] != revision {
			return e.ForbiddenError("oidc_provider_changed", nil)
		}
		if e.Auth != nil {
			if e.Auth.Collection().Id != users.Id || register || (selected != "" && selected != e.Auth.Id) {
				return e.ForbiddenError("oidc_profile_mismatch", nil)
			}
			selected = e.Auth.Id
		}

		links := providerLinks(users, e.ProviderName)
		links["providerId"] = identity
		link, err := tx.FindFirstExternalAuthByExpr(links)
		if err == nil {
			if register {
				return e.ForbiddenError("oidc_account_exists", nil)
			}
			if selected != "" && selected != link.RecordRef() {
				return e.ForbiddenError("oidc_profile_mismatch", nil)
			}
			user, err = tx.FindRecordById(users, link.RecordRef())
			return err
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}

		user, err = tx.FindAuthRecordByEmail(users, profile.Email)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			if selected != "" {
				return e.ForbiddenError("oidc_profile_mismatch", nil)
			}
			if !allowRegistration {
				return e.ForbiddenError("oidc_registration_closed", nil)
			}
			if users.PasswordAuth.Enabled && !register {
				return e.ForbiddenError("oidc_profile_missing", nil)
			}
			user = core.NewRecord(users)
			user.SetEmail(profile.Email)
			user.SetRandomPassword()
			user.Set("name", strings.TrimSpace(profile.Name))
			user.Set("role", "player")
		case err != nil:
			return err
		default:
			if selected != "" && selected != user.Id {
				return e.ForbiddenError("oidc_profile_mismatch", nil)
			}
			if register {
				return e.ForbiddenError("oidc_account_exists", nil)
			}
			bound := providerLinks(users, e.ProviderName)
			bound["recordRef"] = user.Id
			count, err := tx.CountRecords(core.CollectionNameExternalAuths, bound)
			if err != nil {
				return err
			}
			if count > 0 {
				return e.ForbiddenError("oidc_already_linked", nil)
			}
			// An unverified profile may have been pre-created by someone else.
			if !user.Verified() && e.Auth == nil {
				user.SetRandomPassword()
			}
		}
		if !user.Verified() {
			user.SetVerified(true)
			if err := tx.Save(user); err != nil {
				return err
			}
		}
		link = core.NewExternalAuth(tx)
		link.SetCollectionRef(users.Id)
		link.SetRecordRef(user.Id)
		link.SetProvider(e.ProviderName)
		link.SetProviderId(identity)
		return tx.Save(link)
	})
	if err != nil {
		return err
	}
	if err := apis.RecordAuthResponse(e.RequestEvent, user, core.MFAMethodOAuth2, nil); err != nil {
		return err
	}
	if user.GetString("role") == "admin" {
		e.App.Store().Set(proofKey(user.Id, e.ProviderName), adminProof{revision, identity, time.Now().Add(10 * time.Minute)})
	}
	return nil
}

func RequireOtherAdmin(app core.App, users *core.Collection, id string) error {
	conditions := []dbx.Expression{dbx.HashExp{"role": "admin"}, dbx.Not(dbx.HashExp{"id": id})}
	if !users.PasswordAuth.Enabled {
		conditions = append(conditions, dbx.NewExp("id IN (SELECT recordRef FROM _externalAuths WHERE collectionRef = {:collection} AND provider IN ('oidc','oidc2','oidc3'))", dbx.Params{"collection": users.Id}))
	}
	count, err := app.CountRecords(users, conditions...)
	if err != nil {
		return err
	}
	if count == 0 {
		return apis.NewBadRequestError("Wisp needs at least one administrator.", nil)
	}
	return nil
}
