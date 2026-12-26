package mods

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/KevinBonnoron/wisp/internal/nintendo"
)

const (
	gameBananaAPI = "https://gamebanana.com/apiv11"
	userAgent     = "wisp (+https://github.com/KevinBonnoron/wisp)"
	pageSize      = "30"
)

type gameBanana struct {
	api  string
	http *http.Client
	// stall is how long a download may go without a byte.
	stall         time.Duration
	parallelAfter time.Duration

	mu    sync.Mutex
	games map[string]gameMatch
}

type gameMatch struct {
	id      int
	expires time.Time
}

type gbGame struct {
	ID   int    `json:"_idRow"`
	Name string `json:"_sName"`
}

func (g *gameBanana) resolveGame(ctx context.Context, name, platform string) (int, error) {
	name = strings.TrimSpace(name)
	title := nintendo.NameKey(name)
	if title == "" || (platform != "wiiu" && platform != "switch" && platform != "switch2") {
		return 0, nil
	}

	key := platform + ":" + name
	g.mu.Lock()
	match := g.games[key]
	g.mu.Unlock()
	if time.Now().Before(match.expires) {
		return match.id, nil
	}

	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	params := url.Values{"_sModelName": {"Game"}, "_sSearchString": {name}}
	var out struct {
		Records []gbGame `json:"_aRecords"`
	}
	if err := g.get(ctx, "/Util/Search/Results?"+params.Encode(), &out); err != nil {
		return 0, err
	}

	id := matchGame(out.Records, title, platform)
	g.mu.Lock()
	if g.games == nil || len(g.games) >= 1024 {
		g.games = make(map[string]gameMatch)
	}
	g.games[key] = gameMatch{id: id, expires: time.Now().Add(time.Hour)}
	g.mu.Unlock()
	return id, nil
}

var gamePlatform = regexp.MustCompile(`(?i)(?:\s+|[([])\s*(?:Nintendo\s+)?(Wii\s*U|Switch(?:\s*2)?)\s*[])]?$`)

func matchGame(games []gbGame, title, platform string) int {
	best, id := 0, 0
	for _, game := range games {
		if game.ID <= 0 {
			continue
		}
		name, rank := strings.TrimSpace(game.Name), 1
		if tag := gamePlatform.FindStringSubmatch(name); tag != nil {
			if nintendo.NameKey(tag[1]) != platform {
				continue
			}
			name = strings.TrimSuffix(name, tag[0])
			rank = 2
		}
		if nintendo.NameKey(name) != title {
			continue
		}
		switch {
		case rank > best:
			best, id = rank, game.ID
		case rank == best && game.ID != id:
			id = 0
		}
	}
	return id
}

// Result is a mod found on GameBanana.
type Result struct {
	ID           int    `json:"id"`
	Name         string `json:"name"`
	Author       string `json:"author"`
	Category     string `json:"category"`
	Likes        int    `json:"likes"`
	URL          string `json:"url"`
	ThumbnailURL string `json:"thumbnailUrl,omitempty"`
	// Sensitive mods come without a picture.
	Sensitive bool `json:"sensitive"`
}

type Page struct {
	Results []Result `json:"results"`
	HasMore bool     `json:"hasMore"`
}

// File is a download of a mod that Wisp knows how to unpack.
type File struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Size        int64  `json:"size"`
	url         string
}

type gbMedia struct {
	Images []struct {
		BaseURL string `json:"_sBaseUrl"`
		File    string `json:"_sFile"`
		File220 string `json:"_sFile220"`
	} `json:"_aImages"`
}

func (m gbMedia) thumbnail() string {
	if len(m.Images) == 0 || m.Images[0].BaseURL == "" {
		return ""
	}

	img := m.Images[0]
	if img.File220 != "" {
		return img.BaseURL + "/" + img.File220
	}

	return img.BaseURL + "/" + img.File
}

type gbMod struct {
	ID        int     `json:"_idRow"`
	Name      string  `json:"_sName"`
	URL       string  `json:"_sProfileUrl"`
	Likes     int     `json:"_nLikeCount"`
	Sensitive bool    `json:"_bHasContentRatings"`
	HasFiles  bool    `json:"_bHasFiles"`
	Media     gbMedia `json:"_aPreviewMedia"`
	Submitter struct {
		Name string `json:"_sName"`
	} `json:"_aSubmitter"`
	Category struct {
		Name string `json:"_sName"`
	} `json:"_aRootCategory"`
}

type modProfile struct {
	Name    string          `json:"_sName"`
	URL     string          `json:"_sProfileUrl"`
	Media   gbMedia         `json:"_aPreviewMedia"`
	Ratings json.RawMessage `json:"_aContentRatings"`
	Files   []struct {
		ID          int    `json:"_idRow"`
		Name        string `json:"_sFile"`
		Description string `json:"_sDescription"`
		Size        int64  `json:"_nFilesize"`
		URL         string `json:"_sDownloadUrl"`
	} `json:"_aFiles"`
}

func (p modProfile) usableFiles() []File {
	files := []File{}
	for _, f := range p.Files {
		if isArchive(f.Name) && f.URL != "" {
			files = append(files, File{ID: f.ID, Name: f.Name, Description: f.Description, Size: f.Size, url: f.URL})
		}
	}

	return files
}

func (p modProfile) thumbnail() string {
	if len(p.Ratings) > 0 {
		return ""
	}

	return p.Media.thumbnail()
}

// search lists the most liked mods of a game when query is empty.
func (g *gameBanana) search(ctx context.Context, gameID int, query string, page int) (Page, error) {
	endpoint := "/Mod/Index"
	params := url.Values{"_nPage": {strconv.Itoa(page)}, "_nPerpage": {pageSize}}
	if query == "" {
		params.Set("_aFilters[Generic_Game]", strconv.Itoa(gameID))
		params.Set("_sSort", "Generic_MostLiked")
	} else {
		endpoint = "/Util/Search/Results"
		params.Set("_sSearchString", query)
		params.Set("_sModelName", "Mod")
		params.Set("_idGameRow", strconv.Itoa(gameID))
	}

	var out struct {
		Metadata struct {
			Complete bool `json:"_bIsComplete"`
		} `json:"_aMetadata"`
		Records []gbMod `json:"_aRecords"`
	}
	if err := g.get(ctx, endpoint+"?"+params.Encode(), &out); err != nil {
		return Page{}, err
	}

	results := make([]Result, 0, len(out.Records))
	for _, r := range out.Records {
		if !r.HasFiles {
			continue
		}

		result := Result{ID: r.ID, Name: r.Name, Author: r.Submitter.Name, Category: r.Category.Name, Likes: r.Likes, URL: r.URL, Sensitive: r.Sensitive}
		if !r.Sensitive {
			result.ThumbnailURL = r.Media.thumbnail()
		}
		results = append(results, result)
	}

	return Page{Results: results, HasMore: !out.Metadata.Complete && len(out.Records) > 0}, nil
}

func (g *gameBanana) mod(ctx context.Context, id int) (modProfile, error) {
	var p modProfile
	err := g.get(ctx, fmt.Sprintf("/Mod/%d/ProfilePage", id), &p)
	return p, err
}

func (g *gameBanana) get(ctx context.Context, endpoint string, out any) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	resp, err := g.open(ctx, g.api+endpoint)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if err := json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(out); err != nil {
		return fmt.Errorf("%w: %w", ErrSource, err)
	}

	return nil
}

func (g *gameBanana) open(ctx context.Context, target string) (*http.Response, error) {
	return g.request(ctx, target, "", "")
}

func (g *gameBanana) request(ctx context.Context, target, byteRange, etag string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err != nil {
		return nil, fmt.Errorf("%w: invalid URL", ErrSource)
	}

	req.Header.Set("User-Agent", userAgent)
	want := http.StatusOK
	if byteRange != "" {
		want = http.StatusPartialContent
		req.Header.Set("Range", "bytes="+byteRange)
		req.Header.Set("If-Range", etag)
	}
	resp, err := g.http.Do(req)
	if err != nil {
		host := req.URL.Hostname()
		if e, ok := errors.AsType[*url.Error](err); ok {
			if u, parseErr := url.Parse(e.URL); parseErr == nil {
				host = u.Hostname()
			}
			err = e.Err
		}
		return nil, fmt.Errorf("%w: %s: %w", ErrSource, host, err)
	}

	if resp.StatusCode != want {
		resp.Body.Close()
		return nil, fmt.Errorf("%w: %s: HTTP %d (expected %d)", ErrSource, resp.Request.URL.Hostname(), resp.StatusCode, want)
	}

	return resp, nil
}
