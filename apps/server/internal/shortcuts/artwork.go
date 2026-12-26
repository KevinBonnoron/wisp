package shortcuts

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"time"

	"github.com/pocketbase/dbx"
)

func (m *Manager) queueArtwork(id string) {
	if m.artwork == nil {
		return
	}
	m.enrichMu.Lock()
	m.pending[id] = struct{}{}
	m.enrichMu.Unlock()
	select {
	case m.wake <- struct{}{}:
	default:
	}
}

func (m *Manager) missingArtwork() ([]string, error) {
	var ids []string
	err := m.pb.DB().NewQuery(`SELECT id FROM app_shortcuts
		WHERE metadata IS NOT NULL AND json_extract(launchParams, '$.STEAM_APPID') IS NULL
		AND (json_extract(nullif(metadata, ''), '$.platform') IN ('wiiu','switch','switch2')
			OR iconUrls IS NULL OR (iconUrls != '[]' AND json_extract(nullif(iconUrls, ''), '$[0].backdropUrl') IS NULL))`).Column(&ids)
	return ids, err
}

// RunArtwork resumes missing artwork and starts each timeout only when the resolver is free.
func (m *Manager) RunArtwork(ctx context.Context) {
	if m.artwork == nil {
		return
	}
	refresh := func() {
		ids, err := m.missingArtwork()
		if err != nil {
			m.logger.Warn("list missing artwork failed", "err", err)
		}
		for _, id := range ids {
			m.queueArtwork(id)
		}
	}
	refresh()
	ticker := time.NewTicker(24 * time.Hour)
	defer ticker.Stop()

	for ctx.Err() == nil {
		m.enrichMu.Lock()
		var id string
		for id = range m.pending {
			delete(m.pending, id)
			break
		}
		m.enrichMu.Unlock()
		if id == "" {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				refresh()
			case <-m.wake:
			}
			continue
		}
		m.enrich(ctx, id)
	}
}

func (m *Manager) enrich(ctx context.Context, id string) {
	rec, err := m.pb.FindRecordById(collectionShortcuts, id)
	if err != nil {
		return
	}
	var covers []IconURL
	if raw := rec.GetString("iconUrls"); raw != "" && json.Unmarshal([]byte(raw), &covers) != nil {
		return
	}
	var meta struct {
		Hashes
		Platform string `json:"platform"`
	}
	if rec.UnmarshalJSONField("metadata", &meta) != nil {
		return
	}
	var params map[string]string
	if rec.UnmarshalJSONField("launchParams", &params) != nil || params["STEAM_APPID"] != "" {
		return
	}
	externalID, name := rec.GetString("externalId"), rec.GetString("name")
	query := ArtworkQuery{Hashes: meta.Hashes, System: meta.Platform, RomName: romNameFromParams(params), Covers: covers}
	nintendo := meta.Platform == "wiiu" || meta.Platform == "switch" || meta.Platform == "switch2"
	if nintendo {
		if err := m.titles.Refresh(ctx, meta.Platform); err != nil {
			m.logger.Warn("refresh game titles failed", "platform", meta.Platform, "err", err)
		}
		title := m.titles.Match(meta.Platform, externalID, name)
		if title.Name != "" {
			name = title.Name
		}
		if title.ID != "" && strings.HasPrefix(externalID, "switch:") {
			externalID = title.ID
		}
		query.Product, query.Name = title.Product, name
		query.RomName = name + filepath.Ext(query.RomName)
	}
	lookup := covers == nil || len(covers) == 0 && nintendo || len(covers) > 0 && covers[0].BackdropURL == nil
	var icons []IconURL
	if lookup && (query.Hashes.HasAny() || query.System != "" && query.RomName != "") {
		ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
		defer cancel()
		icons, err = m.artwork.Resolve(ctx, query)
		if err != nil {
			m.logger.Debug("artwork lookup failed", "recordID", id, "err", err)
			lookup = len(icons) > 0 && len(covers) == 0
		}
	} else {
		lookup = false
	}
	if !lookup && name == rec.GetString("name") && externalID == rec.GetString("externalId") {
		return
	}
	current, err := m.pb.FindRecordById(collectionShortcuts, id)
	if err != nil || current.GetString("externalId") != rec.GetString("externalId") || current.GetString("name") != rec.GetString("name") ||
		current.GetString("iconUrls") != rec.GetString("iconUrls") || current.GetString("metadata") != rec.GetString("metadata") ||
		current.GetString("launchParams") != rec.GetString("launchParams") {
		return
	}
	current.Set("name", name)
	if externalID != current.GetString("externalId") {
		exists, err := m.pb.CountRecords(collectionShortcuts, dbx.HashExp{"app": current.GetString("app"), "user": current.GetString("user"), "externalId": externalID})
		if err == nil && exists == 0 {
			current.Set("externalId", externalID)
		}
	}
	if lookup {
		if len(icons) == 0 {
			current.Set("iconUrls", "[]")
		} else {
			current.Set("iconUrls", icons)
		}
	}
	if err := m.pb.Save(current.IgnoreUnchangedFields(true)); err != nil {
		m.logger.Warn("save artwork failed", "recordID", id, "err", err)
	}
}
