package nintendo

import (
	"regexp"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

type Title struct {
	ID, Name, Product string
}

func NameKey(name string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, norm.NFD.String(name))
}

var regionTag = regexp.MustCompile(`(?i)\s*(?:\((?:USA|Europe|Japan|World|Rev [0-9]+)\)|\[(?:USA|EUR|JPN|[A-Z0-9]{4}[0-9]{2}|[0-9A-F]{16})\])$`)

func filenameKey(name string) string {
	for strings.HasSuffix(name, ")") || strings.HasSuffix(name, "]") {
		match := regionTag.FindStringIndex(name)
		if match == nil {
			break
		}
		name = name[:match[0]]
	}
	if title, rest, ok := strings.Cut(name, ", The - "); ok {
		name = "The " + title + " - " + rest
	}
	return NameKey(name)
}

type index struct {
	byID, byName, aliases map[string]Title
}

func newIndex() *index {
	return &index{make(map[string]Title), make(map[string]Title), make(map[string]Title)}
}

func (idx *index) match(id, name string) Title {
	if idx == nil {
		return Title{}
	}
	if t, ok := idx.byID[strings.ToUpper(id)]; ok {
		return t
	}
	key := filenameKey(name)
	if t, ok := idx.byName[key]; ok {
		return t
	}
	return idx.aliases[key]
}

func (idx *index) alias(key string, t Title) {
	if prev, found := idx.aliases[key]; found && prev != t {
		idx.aliases[key] = Title{}
		return
	}
	idx.aliases[key] = t
}

func (idx *index) add(t Title) {
	if t.ID != "" {
		idx.byID[t.ID] = t
	}
	key := NameKey(t.Name)
	if prev, ok := idx.byName[key]; ok && prev != t {
		if prev.Name != t.Name {
			t = Title{}
		} else {
			// Regional editions share artwork, not necessarily a title ID.
			t = prev
			t.ID = ""
		}
	}
	idx.byName[key] = t
	if stem, _, ok := strings.Cut(t.Name, " - "); ok && strings.Contains(stem, ":") {
		idx.alias(NameKey(stem), t)
	}
}
