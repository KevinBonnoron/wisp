package screenscraper

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/KevinBonnoron/wisp/internal/nintendo"
	"github.com/KevinBonnoron/wisp/internal/shortcuts"
)

func (c *Client) switch2Artwork(ctx context.Context, title string) ([]shortcuts.IconURL, error) {
	key := nintendo.NameKey(title)
	if key == "" {
		return nil, nil
	}
	params := url.Values{
		"q":  {`title:"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(title) + `"`},
		"fq": {"type:GAME AND originally_for_t:BEE"},
		"fl": {"title,image_url_sq_s,image_url_h2x1_s"}, "wt": {"json"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://search.nintendo-europe.com/en/select?"+params.Encode(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("Nintendo catalog status %d", resp.StatusCode)
	}
	var results struct {
		Response struct {
			Docs []struct {
				Title  string `json:"title"`
				Cover  string `json:"image_url_sq_s"`
				Banner string `json:"image_url_h2x1_s"`
			} `json:"docs"`
		} `json:"response"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&results); err != nil {
		return nil, err
	}
	for _, game := range results.Response.Docs {
		if nintendo.NameKey(game.Title) != key || game.Cover == "" {
			continue
		}
		if err := os.MkdirAll(c.coverDir, 0755); err != nil {
			return nil, err
		}
		cover, err := c.nintendoImage(ctx, game.Cover)
		if err != nil || cover == "" {
			return nil, err
		}
		banner, err := c.nintendoImage(ctx, game.Banner)
		return []shortcuts.IconURL{{Region: "eu", URL: cover, BackdropURL: &banner}}, err
	}
	return nil, nil
}

func (c *Client) nintendoImage(ctx context.Context, raw string) (string, error) {
	if !strings.HasPrefix(raw, "https://www.nintendo.com/eu/media/images/") {
		return "", nil
	}
	return c.cacheImage(ctx, fmt.Sprintf("%x", sha256.Sum256([]byte(raw))), raw)
}
