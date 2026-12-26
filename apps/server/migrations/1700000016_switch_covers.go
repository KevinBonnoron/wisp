package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(repairShortcutArtwork, nil)
}

func repairShortcutArtwork(app core.App) error {
	_, err := app.DB().NewQuery(`
		UPDATE app_shortcuts SET metadata = json_set(
			CASE WHEN json_type(nullif(metadata, '')) = 'object' THEN metadata ELSE '{}' END,
			'$.platform', CASE
				WHEN apps.slug = 'cemu' THEN 'wiiu'
				WHEN length(externalId) = 16 AND externalId NOT GLOB '*[^0-9a-fA-F]*'
					AND substr(externalId, 1, 2) IN ('01', '04')
					THEN CASE substr(externalId, 1, 2) WHEN '04' THEN 'switch2' ELSE 'switch' END
				WHEN externalId LIKE 'switch2:%' OR externalId LIKE '%.nup'
					OR json_extract(nullif(launchParams, ''), '$.SHORTCUT_PATH') LIKE '%.nup' THEN 'switch2'
				ELSE 'switch'
			END)
		FROM apps
		WHERE app = apps.id AND apps.slug IN ('cemu', 'eden', 'eden-nx2')
			AND coalesce(json_extract(nullif(metadata, ''), '$.platform'), '') = ''
			AND json_extract(nullif(launchParams, ''), '$.STEAM_APPID') IS NULL
	`).Execute()
	if err != nil {
		return err
	}

	// Cached filenames don't identify the system that supplied the image.
	_, err = app.DB().NewQuery(`
		WITH candidates AS (
			SELECT id, iconUrls,
				app IN (SELECT id FROM apps WHERE slug IN ('cemu', 'eden', 'eden-nx2'))
				AND json_extract(nullif(launchParams, ''), '$.STEAM_APPID') IS NULL
				AND json_extract(nullif(metadata, ''), '$.platform') IN ('wiiu', 'switch', 'switch2') AS nintendo
			FROM app_shortcuts
			WHERE iconUrls IS NOT NULL
		), artwork AS (
			SELECT c.id, c.nintendo, icon.value,
				json_extract(icon.value, '$.url') AS cover,
				json_extract(icon.value, '$.backdropUrl') AS backdrop
			FROM candidates c LEFT JOIN json_each(nullif(c.iconUrls, '')) icon ON icon.type = 'object'
			WHERE (c.nintendo AND (coalesce(json_array_length(nullif(c.iconUrls, '')), 0) = 0 OR c.iconUrls LIKE '%/api/covers/%'))
				OR c.iconUrls LIKE '%screenscraper.fr%' OR c.iconUrls LIKE '%/mediaJeu.php%'
				OR c.iconUrls LIKE '%devpassword=%' OR c.iconUrls LIKE '%sspassword=%'
		), repaired AS (
			SELECT id, nullif(json_group_array(json(CASE
				WHEN backdrop LIKE '%screenscraper.fr%' OR backdrop LIKE '%/mediaJeu.php%'
					OR backdrop LIKE '%devpassword=%' OR backdrop LIKE '%sspassword=%'
					OR (nintendo AND backdrop LIKE '/api/covers/%') THEN json_remove(value, '$.backdropUrl')
				ELSE value END)) FILTER (WHERE cover IS NOT NULL
					AND cover NOT LIKE '%screenscraper.fr%' AND cover NOT LIKE '%/mediaJeu.php%'
					AND cover NOT LIKE '%devpassword=%' AND cover NOT LIKE '%sspassword=%'
					AND NOT (nintendo AND cover LIKE '/api/covers/%')), '[]') AS icons
			FROM artwork GROUP BY id
		)
		UPDATE app_shortcuts SET iconUrls = repaired.icons FROM repaired WHERE app_shortcuts.id = repaired.id
	`).Execute()
	return err
}
