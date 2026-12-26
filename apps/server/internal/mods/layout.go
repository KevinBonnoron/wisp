package mods

import (
	"io/fs"
	"os"
	"path"
	"regexp"
	"slices"
	"strings"
)

// layout is how a game expects a mod folder to look.
type layout struct {
	isMod func([]fs.DirEntry) bool
	// skip names folders that hold something else than mods.
	skip []string
	// keepName is for games that expect a mod's folder to keep its own name.
	keepName bool
	// plainName is for games that only accept lowercase letters, digits and underscores.
	plainName bool
	// finish, if set, adapts an unpacked mod folder before it is put in place.
	finish func(root *os.Root, dir string) error
}

var layouts = map[string]layout{
	"layeredfs": {
		isMod: func(entries []fs.DirEntry) bool {
			return findEntry(entries, "romfs", true) != "" || findEntry(entries, "exefs", true) != ""
		},
		finish: func(root *os.Root, dir string) error {
			if err := lowercase(root, dir, "romfs", true); err != nil {
				return err
			}

			return lowercase(root, dir, "exefs", true)
		},
	},
	"cemu-graphic-pack": {
		isMod: func(entries []fs.DirEntry) bool { return findEntry(entries, "rules.txt", false) != "" },
		finish: func(root *os.Root, dir string) error {
			if err := lowercase(root, dir, "rules.txt", false); err != nil {
				return err
			}

			rules := path.Join(dir, "rules.txt")
			data, err := root.ReadFile(rules)
			if err != nil {
				return err
			}

			return root.WriteFile(rules, []byte(enableByDefault(string(data))), 0o644)
		},
	},
}

func findEntry(entries []fs.DirEntry, name string, dir bool) string {
	for _, e := range entries {
		if e.IsDir() == dir && strings.EqualFold(e.Name(), name) {
			return e.Name()
		}
	}

	return ""
}

// Archives are made on Windows, where the case of these names does not matter.
func lowercase(root *os.Root, dir, name string, isDir bool) error {
	entries, err := fs.ReadDir(root.FS(), dir)
	if err != nil {
		return err
	}

	if found := findEntry(entries, name, isDir); found != "" && found != name {
		return root.Rename(path.Join(dir, found), path.Join(dir, name))
	}

	return nil
}

// enableByDefault sets the option Cemu reads for a pack its settings do not mention.
// Without it, an installed pack stays off until it is ticked in Cemu.
func enableByDefault(rules string) string {
	var out strings.Builder
	inDefinition := false
	for line := range strings.Lines(rules) {
		trimmed := strings.TrimSpace(strings.TrimPrefix(line, "\ufeff"))
		if strings.HasPrefix(trimmed, "[") {
			inDefinition = strings.HasPrefix(strings.ToLower(trimmed), "[definition]")
			out.WriteString(line)
			if inDefinition {
				if !strings.HasSuffix(line, "\n") {
					out.WriteString("\n")
				}
				out.WriteString("default = 1\n")
			}
			continue
		}

		key, _, _ := strings.Cut(trimmed, "=")
		if inDefinition && strings.EqualFold(strings.TrimSpace(key), "default") {
			continue
		}

		out.WriteString(line)
	}

	return out.String()
}

// findMods lists the outermost mod folders under dir. An archive holds several when
// it offers variants.
func findMods(root *os.Root, dir string, l layout) ([]string, error) {
	var found []string
	err := fs.WalkDir(root.FS(), dir, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return err
		}

		if d.Name() == "__MACOSX" || slices.ContainsFunc(l.skip, func(name string) bool { return strings.EqualFold(name, d.Name()) }) {
			return fs.SkipDir
		}

		entries, err := fs.ReadDir(root.FS(), p)
		if err != nil {
			return err
		}

		if l.isMod(entries) {
			found = append(found, p)
			return fs.SkipDir
		}

		return nil
	})
	return found, err
}

// Wrapper folders that tell nothing about a variant.
var wrapperFolder = regexp.MustCompile(`(?i)^(atmosphere|contents|mods|load|sdmc|[0-9a-f]{16})$`)

// variantNames names mod folders by what sets their paths apart.
func variantNames(dirs []string) []string {
	split := make([][]string, len(dirs))
	for i, dir := range dirs {
		split[i] = strings.Split(dir, "/")
	}

	shared := 0
	for ; shared < len(split[0]); shared++ {
		same := true
		for _, parts := range split {
			same = same && shared < len(parts) && parts[shared] == split[0][shared]
		}
		if !same {
			break
		}
	}

	names := make([]string, len(dirs))
	for i, parts := range split {
		var kept []string
		for _, part := range parts[shared:] {
			if !wrapperFolder.MatchString(part) {
				kept = append(kept, part)
			}
		}
		if len(kept) == 0 {
			kept = parts[len(parts)-1:]
		}

		names[i] = strings.Join(kept, " - ")
	}

	return names
}
