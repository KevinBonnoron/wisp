package nintendo

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"
)

func TestWiiUTitleIDAndOfflineRefresh(t *testing.T) {
	dir := t.TempDir()
	c := NewCatalog(dir)
	files := fstest.MapFS{
		"wiiutdb.txt": {Data: []byte("TITLES = https://www.gametdb.com\nABCE01 = The Quest: Part II\nABCP01 = The Quest: Part II\n")},
		"w/index.php": {Data: []byte("| 00050000-10123400\n| THE QUEST PART II\n| WUP-P-ABCP\n| 0001\n")},
	}
	c.client.Transport = http.NewFileTransportFS(files)
	if err := c.Refresh(t.Context(), "wiiu"); err != nil {
		t.Fatal(err)
	}
	if got := c.Match("wiiu", "wiiu:Game.wua", "Quest, The - Part II (USA)"); got.Name != "The Quest: Part II" || got.ID != "" {
		t.Fatalf("filename must not invent a regional title ID: %+v", got)
	}
	for _, f := range wiiUFeeds {
		if err := os.Chtimes(filepath.Join(dir, f.file), time.Time{}, time.Unix(1, 0)); err != nil {
			t.Fatal(err)
		}
	}
	c = NewCatalog(dir)
	c.client.Transport = http.NewFileTransportFS(fstest.MapFS{"wiiutdb.txt": {Data: []byte("<html>offline</html>")}})
	if err := c.Refresh(t.Context(), "wiiu"); err == nil {
		t.Fatal("expected refresh failure")
	}
	if got := c.Match("wiiu", "0005000010123400", "unrelated"); got.Product != "ABCP01" || got.Name != "The Quest: Part II" {
		t.Fatalf("lost regional match after failed refresh: %+v", got)
	}
}

func TestSwitchEditionsAndAliases(t *testing.T) {
	const id = "0100000000010000"
	idx, next := switchIndex([]byte("ABCDE = Series 2: Island - A Story\nFGHIJ = Series 2\n"), []byte("ABCDE = Série 2 : L’Île\n"), map[string]string{"ABCDE": id}, []listing{
		{Title: "Series 2: Island - A Story Deluxe", ID: id, System: "BEE"},
	})
	for _, alias := range []string{"Series 2 - Island", "Serie 2 L'Ile"} {
		if got := idx.match("", alias); got.ID != id || got.Product != "ABCDE" || got.Name != "Series 2: Island - A Story" {
			t.Fatalf("%s: %+v", alias, got)
		}
	}
	if got := idx.match("", "Series 2"); got.Product != "FGHIJ" {
		t.Fatalf("confused original and expansion: %+v", got)
	}
	if got := next.match(id, ""); got.Product != "" || got.Name != "Series 2: Island - A Story Deluxe" {
		t.Fatalf("confused platforms sharing an application ID: %+v", got)
	}
}
