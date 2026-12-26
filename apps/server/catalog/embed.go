// Package official is the app catalog shipped inside the wisp binary.
package official

import "embed"

//go:embed manifest.json */app.json */icon.svg */i18n/*.json
var FS embed.FS
