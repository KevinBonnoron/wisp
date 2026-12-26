package mods

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"sync"
	"time"
)

var errDownloadComplete = errors.New("download complete")

type download struct {
	manager *Manager
	out     *os.File
	in      *Install
	workers sync.WaitGroup
	mu      sync.Mutex
	parts   [4]downloadPart
	finish  context.CancelCauseFunc
}

type downloadPart struct {
	next, end int64
}

// Only the contiguous prefix is safe to use as a resume offset.
func (d *download) prefix() int64 {
	for _, part := range d.parts {
		if part.next < part.end {
			return part.next
		}
	}
	return d.in.Downloaded
}

func (d *download) startRanges(ctx context.Context, target, tag string) {
	start, total := d.parts[0].next, d.in.Total
	d.manager.logger.Info("accelerating mod download", "job", d.in.ID, "file", d.in.FileID, "offset", start, "streams", len(d.parts))
	for i := range d.parts {
		end := start + (total-start)*int64(i+1)/int64(len(d.parts))
		if i == 0 {
			d.parts[i].end = end
			continue
		}
		from := d.parts[i-1].end
		d.parts[i] = downloadPart{next: from, end: end}
		d.workers.Go(func() {
			err := d.fetchPart(ctx, target, tag, from, end)
			if err != nil && ctx.Err() == nil && !errors.Is(err, errDownloadComplete) {
				d.manager.logger.Warn("mod range unavailable; keeping original stream", "job", d.in.ID, "offset", from, "err", err)
			}
		})
	}
}

func (d *download) fetchPart(ctx context.Context, target, tag string, from, end int64) error {
	r := fmt.Sprintf("%d-%d", from, end-1)
	resp, err := d.manager.source.request(ctx, target, r, tag)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.Header.Get("ETag") != tag || resp.Header.Get("Content-Range") != fmt.Sprintf("bytes %s/%d", r, d.in.Total) || resp.ContentLength != end-from {
		return fmt.Errorf("%w: inconsistent range response", ErrSource)
	}
	_, err = io.CopyN(&downloadStream{d: d, pos: from, auxiliary: true}, resp.Body, end-from)
	return err
}

type downloadStream struct {
	d          *download
	pos        int64
	auxiliary  bool
	accelerate func()
}

// The original stream keeps running through any gaps. Whichever stream arrives
// first writes the bytes; overlaps never overwrite data or inflate progress.
func (s *downloadStream) Write(p []byte) (int, error) {
	d := s.d
	d.mu.Lock()
	defer d.mu.Unlock()
	size := len(p)
	var added int64
	for i := range d.parts {
		part := &d.parts[i]
		if s.pos >= part.end {
			continue
		}
		if s.pos < part.next {
			if s.auxiliary {
				return 0, errDownloadComplete
			}
			skip := min(part.next-s.pos, int64(len(p)))
			p = p[skip:]
			s.pos += skip
		}
		if n := min(part.end-s.pos, int64(len(p))); n > 0 {
			if _, err := d.out.WriteAt(p[:n], s.pos); err != nil {
				return size - len(p), err
			}
			p = p[n:]
			s.pos += n
			part.next = s.pos
			added += n
		}
		if len(p) == 0 {
			break
		}
	}
	if len(p) > 0 {
		return size - len(p), errTooLarge
	}
	if added > 0 {
		d.manager.mu.Lock()
		d.in.progress(time.Now(), added)
		d.manager.mu.Unlock()
	}
	if s.accelerate != nil && time.Since(d.in.startedAt) >= d.manager.source.parallelAfter {
		if s.pos <= d.in.Total/8 {
			s.accelerate()
		}
		s.accelerate = nil
	}
	if d.parts[1].end != 0 && d.in.Downloaded == d.in.Total {
		d.finish(errDownloadComplete)
		return size, errDownloadComplete
	}
	return size, nil
}

func (in *Install) progress(now time.Time, added int64) {
	in.Stage = "downloading"
	if !in.lastByte.IsZero() && now.Sub(in.lastByte) >= 5*time.Second {
		in.sampleAt, in.sampleBytes, in.BytesPerSecond = now, in.Downloaded, 0
	}
	in.Downloaded += added
	in.lastByte = now
	if elapsed := now.Sub(in.sampleAt); elapsed >= time.Second {
		in.BytesPerSecond = int64(float64(in.Downloaded-in.sampleBytes) / elapsed.Seconds())
		in.sampleAt, in.sampleBytes = now, in.Downloaded
	}
}

func (in Install) snapshot(now time.Time) Install {
	if now.Sub(in.lastByte) >= 5*time.Second {
		in.BytesPerSecond = 0
	}
	return in
}
