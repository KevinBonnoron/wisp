package libraryfile

import (
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/KevinBonnoron/wisp/internal/nintendo"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

var (
	switchID        = regexp.MustCompile(`(?i)\b0[14][0-9a-f]{14}\b`)
	nx2ProgramID    = regexp.MustCompile(`^04[A-F0-9]{10}[02468ACE]0[A-F0-9]{2}$`)
	switchTag       = regexp.MustCompile(`(?i)\[(?:0[14][0-9a-f]{14}|v?\d+(?:\.\d+)*(?:\s*\+[^\]]*)?|base|upd(?:ate)?\d*|dlc[^\]]*)\]`)
	switchVersion   = regexp.MustCompile(`(?i)(?:\[v?|\s+v)(\d{1,9}(?:\.\d+)*)(?:\]|\s*\+|$)`)
	switchAddon     = regexp.MustCompile(`(?i)(?:\[(?:upd(?:ate)?\d*|dlc)\b|\s+(?:-\s*)?(?:update|upd\d*|dlc)(?:\s|$))`)
	switchBundle    = regexp.MustCompile(`(?i)\[base\]|\+\s*(?:dlc|upd)|\bbase\s*\+`)
	trailingVersion = regexp.MustCompile(`(?i)\s+v\d+(?:\.\d+)*$`)
)

type switchGame struct {
	index   int
	id      string
	key     string
	version []int
	bundle  bool
}

func parseSwitch(s *shortcuts.Shortcut, index int) (switchGame, bool) {
	raw := s.Name
	id := s.ExternalID
	if len(id) != 16 || !switchID.MatchString(id) {
		id = switchID.FindString(raw)
	}
	g := switchGame{index: index, id: strings.ToUpper(id), bundle: switchBundle.MatchString(raw)}
	name := strings.TrimSpace(switchTag.ReplaceAllString(raw, ""))
	name = trailingVersion.ReplaceAllString(name, "")
	if title, rest, ok := strings.Cut(name, ", The - "); ok {
		name = "The " + title + " - " + rest
	}
	if name != "" {
		s.Name = name
	}
	g.key = strings.ToLower(s.Name)
	if match := switchVersion.FindStringSubmatch(raw); match != nil {
		for _, part := range strings.Split(match[1], ".") {
			v, _ := strconv.Atoi(part)
			g.version = append(g.version, v)
		}
	}
	if g.id != "" {
		patch := g.id[13] == '8'
		if patch {
			g.id = g.id[:13] + "0" + g.id[14:]
		}
		// A playable NX2 edition can have a program suffix. The upper
		// half of the 0x2000 block is reserved for DLC, even in a .nup.
		application := strings.HasSuffix(g.id, "000")
		if strings.HasPrefix(g.id, "04") && strings.EqualFold(filepath.Ext(s.LaunchParams["SHORTCUT_PATH"]), ".nup") {
			application = nx2ProgramID.MatchString(g.id)
		}
		if !application {
			g.id = ""
		}
		if patch || !application {
			return g, false
		}
	}
	return g, g.bundle || !switchAddon.MatchString(raw)
}

func selectSwitch(entries []shortcuts.Shortcut, titles *nintendo.Catalog) []shortcuts.Shortcut {
	var games []switchGame
	ids := make(map[string]string)
	for i := range entries {
		s := &entries[i]
		platform := s.Metadata["platform"]
		if platform == "wiiu" && titles != nil {
			if t := titles.Match(platform, s.ExternalID, s.Name); t.Name != "" {
				s.Name = t.Name
			}
		}
		if platform != "switch" && platform != "switch2" {
			continue
		}
		g, playable := parseSwitch(s, i)
		if strings.HasPrefix(g.id, "04") || (g.id == "" && strings.EqualFold(filepath.Ext(s.LaunchParams["SHORTCUT_PATH"]), ".nup")) {
			s.Metadata["platform"] = "switch2"
		}
		g.key = s.Metadata["platform"] + ":" + g.key
		if playable {
			games = append(games, g)
		} else {
			s.Name = ""
		}
		// A patch identifies its base even when only the patch filename has an ID.
		if id := g.id; id != "" {
			if prev, ok := ids[g.key]; ok && prev != id {
				id = ""
			}
			ids[g.key] = id
		}
	}

	best := make(map[string]switchGame)
	for _, g := range games {
		s := &entries[g.index]
		path := s.LaunchParams["SHORTCUT_PATH"]
		inferred, found := ids[g.key]
		if g.id == "" {
			g.id = inferred
		}
		if titles != nil && (!found || g.id != "") {
			t := titles.Match(s.Metadata["platform"], g.id, s.Name)
			if g.id == "" {
				g.id = t.ID
			}
			if t.Name != "" {
				s.Name = t.Name
			}
		}
		if g.id != "" {
			s.ExternalID = g.id
			g.key = g.id
		}
		if filepath.Ext(path) != "" {
			if old := "switch:" + filepath.Base(path); old != s.ExternalID {
				s.PreviousIDs = []string{old}
			}
		}
		if prev, ok := best[g.key]; ok {
			cmp := slices.Compare(g.version, prev.version)
			if cmp < 0 || cmp == 0 && (!g.bundle || prev.bundle) {
				g, prev = prev, g
			}
			winner, other := &entries[g.index], &entries[prev.index]
			other.Name = ""
			winner.PreviousIDs = append(winner.PreviousIDs, other.PreviousIDs...)
			if other.ExternalID != winner.ExternalID {
				winner.PreviousIDs = append(winner.PreviousIDs, other.ExternalID)
			}
		}
		best[g.key] = g
	}
	return slices.DeleteFunc(entries, func(s shortcuts.Shortcut) bool { return s.Name == "" })
}
