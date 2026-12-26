package nintendo

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"regexp"
	"strings"
)

var applicationID = regexp.MustCompile(`^(01|04)[A-F0-9]{11}000$`)

type listing struct {
	Title  string `json:"title"`
	ID     string `json:"application_id_s"`
	System string `json:"originally_for_t"`
}

func listings(data []byte) ([]listing, error) {
	var result struct {
		Response struct{ Docs []listing }
	}
	err := json.Unmarshal(data, &result)
	return result.Response.Docs, err
}

func cartridges(data []byte) (map[string]string, error) {
	codes := make(map[string]string)
	d := xml.NewDecoder(bytes.NewReader(data))
	for {
		token, err := d.Token()
		if err != nil {
			return nil, err
		}
		switch elem := token.(type) {
		case xml.StartElement:
			if elem.Name.Local != "release" {
				continue
			}
			var cart struct {
				Serial string `xml:"serial"`
				ID     string `xml:"titleid"`
			}
			if err := d.DecodeElement(&cart, &elem); err != nil {
				return nil, err
			}
			code, ok := strings.CutPrefix(cart.Serial, "LA-H-")
			id, _, _ := strings.Cut(strings.ToUpper(cart.ID), " ")
			if ok && applicationID.MatchString(id) && codes[code] == "" {
				codes[code] = id
			}
		case xml.EndElement:
			if elem.Name.Local == "releases" {
				return codes, nil
			}
		}
	}
}

func switchIndex(products, localized []byte, codes map[string]string, games []listing) (*index, *index) {
	idx, next := newIndex(), newIndex()
	for _, g := range games {
		id := strings.ToUpper(g.ID)
		if !applicationID.MatchString(id) || g.Title == "" {
			continue
		}
		t := Title{ID: id, Name: g.Title}
		switch g.System {
		case "HAC":
			idx.add(t)
		case "BEE":
			next.add(t)
			if name, ok := strings.CutSuffix(t.Name, " – Nintendo Switch 2 Edition"); ok {
				// The store may list the original Switch ID, not the NX2 program ID.
				next.alias(NameKey(name), Title{Name: t.Name})
			}
		}
	}
	byCode := make(map[string]Title)
	for code, name := range productNames(products) {
		key := NameKey(name)
		t := Title{ID: codes[code], Product: code, Name: name}
		byCode[code] = t
		if t.ID != "" {
			idx.byID[t.ID] = t
		}
		// Use the regional store's ID to disambiguate identically named cartridges.
		prev, found := idx.byName[key]
		if found && prev.ID != "" {
			if prev.ID == t.ID || prev.Product == "" && t.ID == "" {
				prev.Product = code
				prev.Name = name
				idx.byID[prev.ID] = prev
				idx.byName[key] = prev
			}
			continue
		}
		if !found || prev.Product != "" && t.ID != "" {
			idx.byName[key] = t
		}
		if stem, _, ok := strings.Cut(name, " - "); ok && strings.Contains(stem, ":") {
			idx.alias(NameKey(stem), t)
		}
	}
	for code, name := range productNames(localized) {
		if t, ok := byCode[code]; ok && t.Name != name {
			idx.alias(NameKey(name), t)
		}
	}
	return idx, next
}
