package nintendo

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	catalogLifetime = 7 * 24 * time.Hour
	maxCatalogSize  = 16 << 20
)

type Catalog struct {
	dir     string
	client  *http.Client
	refresh sync.Mutex
	mu      sync.RWMutex
	indexes map[string]*index
	next    map[string]time.Time
}

func NewCatalog(dir string) *Catalog {
	return &Catalog{dir: dir, client: &http.Client{Timeout: 15 * time.Second}, indexes: make(map[string]*index), next: make(map[string]time.Time)}
}

func (c *Catalog) Match(system, id, name string) Title {
	c.mu.RLock()
	idx := c.indexes[system]
	c.mu.RUnlock()
	return idx.match(id, name)
}

type feed struct {
	file, url string
	valid     func([]byte) bool
}

func productList(body []byte) bool {
	return bytes.HasPrefix(body, []byte("TITLES = https://www.gametdb.com")) && bytes.Count(body, []byte(" = ")) > 1
}

var wiiUFeeds = []feed{
	{"wiiu.txt", "https://www.gametdb.com/wiiutdb.txt?LANG=EN", productList},
	{"wiiu-ids.txt", "https://wiiubrew.org/w/index.php?title=Title_database&action=raw", wiiURow.Match},
}

const storeURL = "https://search.nintendo-europe.com/en/select?q=type%3AGAME+AND+originally_for_t%3A%28HAC+OR+BEE%29+AND+application_id_s%3A%5B%2A+TO+%2A%5D&fl=title%2Capplication_id_s%2Coriginally_for_t&rows=30000&wt=json"

// Refresh runs on the artwork worker; scans only read immutable snapshots.
func (c *Catalog) Refresh(ctx context.Context, system string) error {
	if system == "switch2" {
		system = "switch"
	}
	c.refresh.Lock()
	defer c.refresh.Unlock()
	if time.Now().Before(c.next[system]) {
		return nil
	}
	var games []listing
	var codes map[string]string
	feeds := wiiUFeeds
	if system == "switch" {
		feeds = []feed{
			{"switch.txt", "https://www.gametdb.com/switchtdb.txt?LANG=EN", productList},
			{"switch-fr.txt", "https://www.gametdb.com/switchtdb.txt?LANG=FR", productList},
			{"cards.xml", "https://nswdb.com/xml.php", func(b []byte) bool {
				var err error
				codes, err = cartridges(b)
				return err == nil && len(codes) != 0
			}},
			{"eshop.json", storeURL, func(b []byte) bool {
				var err error
				games, err = listings(b)
				return err == nil && len(games) != 0
			}},
		}
	} else if system != "wiiu" {
		return nil
	}
	data := make([][]byte, len(feeds))
	errs := make([]error, len(feeds))
	var wg sync.WaitGroup
	for i, f := range feeds {
		wg.Go(func() { data[i], errs[i] = c.read(ctx, f) })
	}
	wg.Wait()
	err := errors.Join(errs...)
	c.next[system] = time.Now().Add(24 * time.Hour)
	if err != nil {
		c.next[system] = time.Now().Add(time.Hour)
	}
	var first, second *index
	if system == "wiiu" {
		first = wiiUIndex(data[0], data[1])
	} else {
		first, second = switchIndex(data[0], data[1], codes, games)
	}
	c.mu.Lock()
	if len(first.byName) != 0 {
		c.indexes[system] = first
	}
	if second != nil && len(second.byName) != 0 {
		c.indexes["switch2"] = second
	}
	c.mu.Unlock()
	return err
}

func (c *Catalog) read(ctx context.Context, f feed) ([]byte, error) {
	path := filepath.Join(c.dir, f.file)
	stat, err := os.Stat(path)
	if err == nil && time.Since(stat.ModTime()) < catalogLifetime {
		if data, err := os.ReadFile(path); err == nil && f.valid(data) {
			return data, nil
		}
	}
	data, err := c.download(ctx, f)
	if err != nil {
		old, readErr := os.ReadFile(path)
		if readErr != nil || !f.valid(old) {
			old = nil
		}
		return old, fmt.Errorf("%s: %w", f.file, err)
	}
	if err := os.MkdirAll(c.dir, 0755); err != nil {
		return data, err
	}
	if err := os.WriteFile(path+".tmp", data, 0644); err != nil {
		return data, err
	}
	return data, os.Rename(path+".tmp", path)
}

func (c *Catalog) download(ctx context.Context, f feed) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, f.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "wisp (+https://github.com/KevinBonnoron/wisp)")
	resp, err := c.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxCatalogSize+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxCatalogSize || !f.valid(body) {
		return nil, errors.New("invalid title catalog")
	}
	return body, nil
}
