package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

// One picture quality replaced the encoder's own settings, and the default audio devices got a name.
func init() {
	m.Register(func(app core.App) error {
		for _, query := range []string{
			`UPDATE users SET hudPrefs = json_remove(hudPrefs,
				'$.videoBitrate', '$.videoBitrateAuto', '$.videoCrf', '$.jpegQuality', '$.paintOverQuality', '$.browserCursors',
				'$.cssScaling', '$.useCpu', '$.rateControlMode', '$.videoStreamingMode')
				WHERE json_type(hudPrefs) = 'object'`,
			`UPDATE users SET hudPrefs = json_set(hudPrefs, '$.audioOutputDeviceId', 'default')
				WHERE json_type(hudPrefs) = 'object' AND json_extract(hudPrefs, '$.audioOutputDeviceId') = ''`,
			`UPDATE users SET hudPrefs = json_set(hudPrefs, '$.microphoneDeviceId', 'default')
				WHERE json_type(hudPrefs) = 'object' AND json_extract(hudPrefs, '$.microphoneDeviceId') = ''`,
		} {
			if _, err := app.DB().NewQuery(query).Execute(); err != nil {
				return err
			}
		}
		return nil
	}, nil)
}
