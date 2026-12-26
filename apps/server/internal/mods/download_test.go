package mods

import (
	"bytes"
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync/atomic"
	"testing"
	"time"
)

func TestSlowModRanges(t *testing.T) {
	data := make([]byte, (1<<20)+17)
	for i := range data {
		data[i] = byte(i*31 + i/1024)
	}
	for _, mode := range []string{"parallel", "ignored", "changed", "incorrect range", "partial"} {
		t.Run(mode, func(t *testing.T) {
			var requested atomic.Int32
			ready := make(chan struct{})
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("ETag", `"same"`)
				w.Header().Set("Accept-Ranges", "bytes")
				rangeHeader := r.Header.Get("Range")
				if rangeHeader == "" {
					w.Header().Set("Content-Length", strconv.Itoa(len(data)))
					w.Write(data[:1])
					w.(http.Flusher).Flush()
					select {
					case <-ready:
					case <-r.Context().Done():
						return
					}
					if mode == "parallel" {
						w.Write(data[1 : 1+(len(data)-1)/4])
						w.(http.Flusher).Flush()
						<-r.Context().Done()
					} else {
						w.Write(data[1:])
					}
					return
				}
				defer func() {
					if requested.Add(1) == 3 {
						close(ready)
					}
				}()
				var start, end int
				if _, err := fmt.Sscanf(rangeHeader, "bytes=%d-%d", &start, &end); err != nil || start < 1 || end >= len(data) || end < start || r.Header.Get("If-Range") != `"same"` {
					t.Errorf("unexpected range: %v", r.Header)
					w.WriteHeader(400)
					return
				}
				if mode == "ignored" {
					w.Write([]byte("wrong"))
					return
				}
				body := data[start : end+1]
				w.Header().Set("Content-Length", strconv.Itoa(len(body)))
				w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, len(data)))
				switch mode {
				case "changed":
					w.Header().Set("ETag", `"new"`)
					body = make([]byte, len(body))
				case "incorrect range":
					w.Header().Set("Content-Range", "bytes 0-5/6")
					body = make([]byte, len(body))
				case "partial":
					body = body[:len(body)/2]
				}
				w.WriteHeader(http.StatusPartialContent)
				w.Write(body)
			}))
			defer server.Close()
			m := NewManager(nil, nil, slog.Default())
			m.source.parallelAfter = 0
			s := newStore(t, "layeredfs", "load")
			in := &Install{ModID: 1}
			ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
			defer cancel()
			if err := m.download(ctx, s.root, "archive", File{url: server.URL}, in); err != nil {
				t.Fatal(err)
			}
			got, err := s.root.ReadFile("archive")
			if err != nil || !bytes.Equal(got, data) || in.Downloaded != int64(len(data)) || requested.Load() != 3 {
				t.Fatalf("archive differs or progress counted twice: %v, %d bytes, %+v", err, len(got), in)
			}
		})
	}
}

func TestModStalledAtFourPercent(t *testing.T) {
	data := bytes.Repeat([]byte("1234567890"), 10)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("ETag", `"v1"`)
		switch r.Header.Get("Range") {
		case "":
			w.Header().Set("Accept-Ranges", "bytes")
			w.Header().Set("Content-Length", "100")
			w.Write(data[:4])
			w.(http.Flusher).Flush()
			<-r.Context().Done()
		case "bytes=4-":
			w.Header().Set("Content-Range", "bytes 4-99/100")
			w.Header().Set("Content-Length", "96")
			w.WriteHeader(206)
			w.Write(data[4:15])
		case "bytes=15-":
			w.Header().Set("Content-Range", "bytes 15-99/100")
			w.WriteHeader(206)
			w.Write(data[15:])
		default:
			t.Errorf("unexpected resume: %v", r.Header)
			w.WriteHeader(416)
		}
	}))
	defer server.Close()
	m := NewManager(nil, nil, slog.Default())
	m.source.stall = 150 * time.Millisecond
	s := newStore(t, "layeredfs", "load")
	in := &Install{ModID: 1}
	if err := m.download(t.Context(), s.root, "archive", File{url: server.URL}, in); err != nil {
		t.Fatal(err)
	}
	got, err := s.root.ReadFile("archive")
	if err != nil || !bytes.Equal(got, data) || in.Downloaded != 100 {
		t.Fatalf("bad resume: %v, %q, %+v", err, got, in)
	}
}

func TestModSpeedAfterStall(t *testing.T) {
	start := time.Now()
	in := Install{sampleAt: start, Total: 2500000}
	in.progress(start.Add(time.Second), 100000)
	if got := in.snapshot(start.Add(2 * time.Second)); got.BytesPerSecond != 100000 {
		t.Fatalf("initial rate: %+v", got)
	}
	if got := in.snapshot(start.Add(6 * time.Second)); got.BytesPerSecond != 0 || got.Downloaded != 100000 {
		t.Fatalf("stalled progress: %+v", got)
	}
	in.progress(start.Add(21*time.Second), 250000)
	in.progress(start.Add(22*time.Second), 250000)
	if got := in.snapshot(start.Add(22 * time.Second)); got.BytesPerSecond != 500000 {
		t.Fatalf("resumed rate: %+v", got)
	}
}
