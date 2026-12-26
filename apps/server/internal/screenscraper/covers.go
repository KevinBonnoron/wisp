package screenscraper

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"

	"github.com/KevinBonnoron/wisp/internal/shortcuts"
	_ "golang.org/x/image/webp"
)

const CoversPath = "/api/covers"

func (c *Client) gameTDBCover(ctx context.Context, system, product string) ([]shortcuts.IconURL, error) {
	if err := os.MkdirAll(c.coverDir, 0755); err != nil {
		return nil, err
	}
	countries := []string{"US", "EN"}
	if system == "wiiu" && len(product) >= 4 {
		switch product[3] {
		case 'E':
			countries = []string{"US"}
		case 'J':
			countries = []string{"JA"}
		default:
			countries = []string{"EN", "FR", "DE"}
		}
	}
	for _, country := range countries {
		raw := "https://art.gametdb.com/" + system + "/coverM/" + country + "/" + product + ".jpg"
		local, err := c.cacheImage(ctx, fmt.Sprintf("%x", sha256.Sum256([]byte(raw))), raw)
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		region := "eu"
		if country == "US" {
			region = "us"
		} else if country == "JA" {
			region = "jp"
		}
		return []shortcuts.IconURL{{Region: region, URL: local, BackdropURL: new("")}}, nil
	}
	return nil, nil
}

// ScreenScraper embeds the developer password in every media URL.
func (c *Client) cacheArtwork(ctx context.Context, g *game, covers []shortcuts.IconURL) ([]shortcuts.IconURL, error) {
	if len(covers) > 0 && !g.matchesCovers(covers) {
		covers[0].BackdropURL = new("")
		return covers, nil
	}
	if err := os.MkdirAll(c.coverDir, 0755); err != nil {
		return nil, err
	}
	if len(covers) == 0 {
		var err error
		covers, err = c.cacheCovers(ctx, g, g.toIconURLs())
		if err != nil || len(covers) == 0 {
			return nil, err
		}
	}

	backdrop, err := c.cacheBackdrop(ctx, g)
	if err != nil {
		return covers, err
	}
	covers[0].BackdropURL = &backdrop
	return covers, nil
}

func (c *Client) cacheBackdrop(ctx context.Context, g *game) (string, error) {
	var lastErr error
	for _, kind := range []string{"fanart", "ss"} {
		for _, m := range g.Media {
			if m.Type != kind || m.URL == "" {
				continue
			}
			local, err := c.cacheCover(ctx, g, m.URL)
			if err != nil {
				if !errors.Is(err, ErrNotFound) {
					lastErr = err
				}
				continue
			}
			f, err := os.Open(filepath.Join(c.coverDir, filepath.Base(local)))
			if err != nil {
				lastErr = err
				continue
			}
			cfg, _, err := image.DecodeConfig(f)
			f.Close()
			if err == nil && cfg.Width > cfg.Height {
				return local, nil
			}
		}
	}
	return "", lastErr
}

func (c *Client) cacheCovers(ctx context.Context, g *game, icons []shortcuts.IconURL) ([]shortcuts.IconURL, error) {
	out := icons[:0]
	var lastErr error
	for _, icon := range icons {
		switch icon.Region {
		case "wor", "eu", "us", "jp":
		default:
			if len(out) > 0 {
				continue
			}
		}
		local, err := c.cacheCover(ctx, g, icon.URL)
		if err != nil {
			if !errors.Is(err, ErrNotFound) {
				lastErr = err
			}
			continue
		}
		out = append(out, shortcuts.IconURL{Region: icon.Region, URL: local})
	}
	if len(out) == 0 {
		return nil, lastErr
	}
	return out, nil
}

// A filename lookup can return another game on the same system. Cached covers identify the original match.
func (g *game) matchesCovers(covers []shortcuts.IconURL) bool {
	hasLocal := false
	for _, cover := range covers {
		if strings.HasPrefix(cover.URL, CoversPath+"/") {
			hasLocal = true
			break
		}
	}
	if !hasLocal {
		return true
	}
	for _, m := range g.Media {
		if mediaTypeRank(m.Type) < 0 {
			continue
		}
		name, err := g.mediaName(m.URL)
		if err != nil {
			continue
		}
		for _, cover := range covers {
			if cover.URL == CoversPath+"/"+name {
				return true
			}
		}
	}
	return false
}

func (g *game) mediaName(raw string) (string, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || !strings.HasSuffix(u.Hostname(), ".screenscraper.fr") || u.Path != "/api2/mediaJeu.php" {
		return "", errors.New("screenscraper: invalid media URL")
	}
	q := u.Query()
	if q.Get("jeuid") != g.ID || q.Get("systemeid") != g.System.ID || q.Get("media") == "" {
		return "", errors.New("screenscraper: mismatched media URL")
	}
	key := g.System.ID + ":" + g.ID + ":" + q.Get("media")
	return fmt.Sprintf("%x", sha256.Sum256([]byte(key))), nil
}

func (c *Client) cacheCover(ctx context.Context, g *game, raw string) (string, error) {
	name, err := g.mediaName(raw)
	if err != nil {
		return "", err
	}
	return c.cacheImage(ctx, name, raw)
}

func (c *Client) cacheImage(ctx context.Context, name, raw string) (string, error) {
	path := filepath.Join(c.coverDir, name)
	local := CoversPath + "/" + name
	if _, err := os.Stat(path); err == nil {
		return local, nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return "", errors.New("screenscraper: invalid media request")
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", errors.New("screenscraper: media request failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return "", ErrNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("screenscraper: media status %d", resp.StatusCode)
	}

	const maxSize = 8 << 20
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxSize+1))
	if err != nil || len(body) > maxSize || !strings.HasPrefix(http.DetectContentType(body), "image/") {
		return "", errors.New("screenscraper: invalid cover image")
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, body, 0644); err != nil {
		return "", err
	}
	if err := os.Rename(tmp, path); err != nil {
		return "", err
	}
	return local, nil
}
