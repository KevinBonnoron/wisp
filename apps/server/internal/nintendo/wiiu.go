package nintendo

import (
	"bufio"
	"bytes"
	"regexp"
	"strings"
)

var wiiURow = regexp.MustCompile(`(?mi)^\|\s*00050000-([0-9a-f]{8})\s*\n\|[^\n]*\n\|[ \t]*WUP-[A-Z]-([A-Z0-9]{4})\s*\n\|[ \t]*([A-Z0-9]{4})`)

func wiiUIndex(products, database []byte) *index {
	idx := newIndex()
	byCode := make(map[string]Title)
	for code, name := range productNames(products) {
		t := Title{Name: name, Product: code}
		byCode[code] = t
		idx.add(t)
	}
	for _, row := range wiiURow.FindAllSubmatch(database, -1) {
		code := strings.ToUpper(string(row[2]))
		t, ok := byCode[code+strings.ToUpper(string(row[3][2:]))]
		if !ok {
			t, ok = byCode[code]
		}
		if ok {
			t.ID = "00050000" + strings.ToUpper(string(row[1]))
			idx.byID[t.ID] = t
		}
	}
	return idx
}

var productCode = regexp.MustCompile(`^[A-Z0-9]{4,6}$`)

func productNames(data []byte) func(func(string, string) bool) {
	return func(yield func(string, string) bool) {
		s := bufio.NewScanner(bytes.NewReader(data))
		for s.Scan() {
			code, name, ok := strings.Cut(s.Text(), " = ")
			if ok && code != "TITLES" && productCode.MatchString(code) && name != "" && !yield(code, name) {
				return
			}
		}
	}
}
