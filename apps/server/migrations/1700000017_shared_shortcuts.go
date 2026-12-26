package migrations

import (
	"encoding/json"
	"slices"
	"strings"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"

	"github.com/KevinBonnoron/wisp/internal/catalog"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func init() {
	m.Register(shareShortcuts, nil)
}

func shareShortcuts(app core.App) error {
	games, err := app.FindCollectionByNameOrId("app_shortcuts")
	if err != nil {
		return err
	}
	owner := games.Fields.GetByName("user").(*core.RelationField)
	prefs := core.NewBaseCollection("shortcut_preferences")
	prefs.ListRule = types.Pointer(`@request.auth.id != "" && user = @request.auth.id`)
	prefs.ViewRule = prefs.ListRule
	prefs.Fields.Add(
		&core.RelationField{Name: "user", CollectionId: owner.CollectionId, Required: true, CascadeDelete: true, MaxSelect: 1},
		&core.RelationField{Name: "shortcut", CollectionId: games.Id, Required: true, CascadeDelete: true, MaxSelect: 1},
		&core.BoolField{Name: "hidden"},
		&core.DateField{Name: "lastLaunchedAt"},
		&core.TextField{Name: "legacyId"},
		&core.AutodateField{Name: "created", OnCreate: true},
		&core.AutodateField{Name: "updated", OnCreate: true, OnUpdate: true},
	)
	prefs.AddIndex("idx_shortcut_preferences_unique", true, "`user`, `shortcut`", "")
	prefs.AddIndex("idx_shortcut_preferences_shortcut", false, "`shortcut`", "")
	if err := app.Save(prefs); err != nil {
		return err
	}

	if _, err := app.DB().NewQuery(`CREATE TEMP TABLE shared_roms (id TEXT PRIMARY KEY, target TEXT, legacyId TEXT)`).Execute(); err != nil {
		return err
	}
	apps, err := app.FindAllRecords("apps", dbx.HashExp{"catalogSource": catalog.BuiltinSourceURL})
	if err != nil {
		return err
	}
	for _, rec := range apps {
		if installedSharedROMs(rec) {
			if err := groupSharedROMs(app, rec); err != nil {
				return err
			}
		}
	}

	// A profile can have both a filename fallback and its later title ID.
	for _, statement := range []string{
		`INSERT INTO shortcut_preferences (id, user, shortcut, hidden, lastLaunchedAt, legacyId, created, updated)
		 SELECT min(s.id), s.user, coalesce(r.target, s.id), max(s.hidden), max(s.lastLaunchedAt),
		        coalesce(max(r.legacyId), ''), min(s.created), max(s.updated)
		 FROM app_shortcuts s LEFT JOIN shared_roms r ON r.id = s.id
		 WHERE s.hidden OR s.lastLaunchedAt != '' OR r.legacyId != ''
		 GROUP BY s.user, coalesce(r.target, s.id)`,
		`DELETE FROM app_shortcuts WHERE id IN (SELECT id FROM shared_roms WHERE id != target)`,
		`UPDATE app_shortcuts SET user = '' WHERE id IN (SELECT id FROM shared_roms WHERE id = target)`,
		`DROP TABLE shared_roms`,
	} {
		if _, err := app.DB().NewQuery(statement).Execute(); err != nil {
			return err
		}
	}

	owner.Required = false
	games.ListRule = types.Pointer(`@request.auth.id != "" && (user = "" || user = @request.auth.id)`)
	games.ViewRule = games.ListRule
	games.UpdateRule = nil
	games.Fields.RemoveByName("hidden")
	games.Fields.RemoveByName("lastLaunchedAt")
	return app.Save(games)
}

func installedSharedROMs(rec *core.Record) bool {
	var base catalog.Spec
	switch rec.GetString("catalogSpec") {
	case "", "null":
		var err error
		base, err = catalog.BuiltinSpec(rec.GetString("slug"))
		if err != nil {
			return false
		}
	default:
		if rec.UnmarshalJSONField("catalogSpec", &base) != nil {
			return false
		}
	}
	var overrides catalog.Overrides
	if rec.GetString("spec") != "" && rec.UnmarshalJSONField("spec", &overrides) != nil {
		return false
	}
	spec := catalog.Merge(base, &overrides)
	return spec.SharedROMs()
}

type legacyROM struct {
	ID         string `db:"id"`
	ExternalID string `db:"externalId"`
	Params     []byte `db:"launchParams"`
	Metadata   []byte `db:"metadata"`
	Icons      []byte `db:"iconUrls"`
}

func groupSharedROMs(app core.App, rec *core.Record) error {
	var rows []legacyROM
	err := app.DB().NewQuery(`SELECT id, externalId, launchParams, metadata, iconUrls FROM app_shortcuts
		WHERE app = {:app} ORDER BY instr(externalId, ':') > 0, updated DESC, id`).Bind(dbx.Params{"app": rec.Id}).All(&rows)
	if err != nil {
		return err
	}
	slug := rec.GetString("slug")
	canonical := make(map[string]string)
	aliases := make(map[string]string)
	for i := range rows {
		row := &rows[i]
		var params map[string]string
		if json.Unmarshal(row.Params, &params) != nil {
			row.Params = nil
			continue
		}
		params = shortcuts.SharedROMParams(slug, params)
		if params == nil {
			row.Params = nil
			continue
		}
		row.Params, _ = json.Marshal(params)
		path := params["SHORTCUT_PATH"]
		if !strings.Contains(row.ExternalID, ":") {
			if canonical[path] == "" {
				canonical[path] = row.ExternalID
			}
		} else if id := canonical[path]; id != "" && aliases[row.ExternalID] == "" {
			aliases[row.ExternalID] = id
		}
	}

	groups := make(map[string][]*legacyROM)
	for i := range rows {
		row := &rows[i]
		if row.Params != nil {
			id := row.ExternalID
			if alias := aliases[id]; alias != "" {
				id = alias
			}
			groups[id] = append(groups[id], row)
		}
	}
	for _, group := range groups {
		winner := group[0]
		for _, row := range group {
			legacy := ""
			if slug == "cemu" && row != winner {
				legacy = row.ID
			}
			if _, err := app.DB().Insert("shared_roms", dbx.Params{"id": row.ID, "target": winner.ID, "legacyId": legacy}).Execute(); err != nil {
				return err
			}
		}
		values := dbx.Params{"launchParams": string(winner.Params)}
		if len(group) > 1 {
			mergeROMDetails(values, group)
		}
		if _, err := app.DB().Update("app_shortcuts", values, dbx.HashExp{"id": winner.ID}).Execute(); err != nil {
			return err
		}
	}
	return nil
}

func mergeROMDetails(values dbx.Params, group []*legacyROM) {
	metadata := make(map[string]json.RawMessage)
	var icons []shortcuts.IconURL
	var backdrop *string
	for _, row := range group {
		var fields map[string]json.RawMessage
		if json.Unmarshal(row.Metadata, &fields) == nil {
			for key, value := range fields {
				if old := string(metadata[key]); old == "" || old == `""` || old == "null" {
					metadata[key] = value
				}
			}
		}
		var covers []shortcuts.IconURL
		if json.Unmarshal(row.Icons, &covers) != nil {
			continue
		}
		for _, icon := range covers {
			if icon.BackdropURL != nil && (backdrop == nil || *backdrop == "") {
				backdrop = icon.BackdropURL
			}
			if icon.URL != "" && !slices.ContainsFunc(icons, func(other shortcuts.IconURL) bool { return other.Region == icon.Region }) {
				icon.BackdropURL = nil
				icons = append(icons, icon)
			}
		}
	}
	if len(metadata) > 0 {
		raw, _ := json.Marshal(metadata)
		values["metadata"] = string(raw)
	}
	if len(icons) > 0 {
		icons[0].BackdropURL = backdrop
		raw, _ := json.Marshal(icons)
		values["iconUrls"] = string(raw)
	}
}
