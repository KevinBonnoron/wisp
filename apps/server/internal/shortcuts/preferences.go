package shortcuts

import (
	"cmp"
	"database/sql"
	"errors"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

const collectionPreferences = "shortcut_preferences"

func (m *Manager) MarkLaunched(shortcut *core.Record, userID string) error {
	return m.updatePreference(shortcut.Id, userID, func(pref *core.Record) {
		pref.Set("lastLaunchedAt", types.NowDateTime())
	})
}

func (m *Manager) SetHidden(shortcut *core.Record, userID string, hidden bool) error {
	return m.updatePreference(shortcut.Id, userID, func(pref *core.Record) {
		pref.Set("hidden", hidden)
	})
}

// StorageID keeps a profile's original mod folder after shortcut deduplication.
func StorageID(app core.App, shortcutID, userID string) (string, error) {
	pref, err := findPreference(app, shortcutID, userID)
	if err != nil || pref == nil {
		return shortcutID, err
	}
	return cmp.Or(pref.GetString("legacyId"), shortcutID), nil
}

func findPreference(app core.App, shortcutID, userID string) (*core.Record, error) {
	var pref core.Record
	err := app.RecordQuery(collectionPreferences).Where(dbx.HashExp{"user": userID, "shortcut": shortcutID}).One(&pref)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &pref, nil
}

func (m *Manager) updatePreference(shortcutID, userID string, update func(*core.Record)) error {
	return m.pb.RunInTransaction(func(tx core.App) error {
		pref, err := findPreference(tx, shortcutID, userID)
		if err != nil {
			return err
		}
		if pref == nil {
			col, err := tx.FindCollectionByNameOrId(collectionPreferences)
			if err != nil {
				return err
			}
			pref = core.NewRecord(col)
			pref.Set("shortcut", shortcutID)
			pref.Set("user", userID)
		}
		update(pref)
		return tx.Save(pref)
	})
}

// The caller deletes the old shortcut in this transaction, cascading any merged rows.
func mergePreferences(app core.App, fromID, toID string) error {
	prefs, err := app.FindAllRecords(collectionPreferences, dbx.HashExp{"shortcut": fromID})
	if err != nil {
		return err
	}
	for _, old := range prefs {
		pref, err := findPreference(app, toID, old.GetString("user"))
		if err != nil {
			return err
		}
		if pref == nil {
			pref = old
			pref.Set("shortcut", toID)
		} else {
			pref.Set("hidden", pref.GetBool("hidden") || old.GetBool("hidden"))
			if launched := old.GetDateTime("lastLaunchedAt"); launched.After(pref.GetDateTime("lastLaunchedAt")) {
				pref.Set("lastLaunchedAt", launched)
			}
		}
		if pref.GetString("legacyId") == "" {
			pref.Set("legacyId", cmp.Or(old.GetString("legacyId"), fromID))
		}
		if err := app.Save(pref); err != nil {
			return err
		}
	}
	return nil
}
