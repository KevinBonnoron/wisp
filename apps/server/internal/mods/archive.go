package mods

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path"
	"strings"

	"github.com/mholt/archives"
)

// MaxBytes bounds what one mod may write to disk, packed or unpacked.
const MaxBytes = 32 << 30

var errTooLarge = errors.New("mod is too large")

func isArchive(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".zip", ".7z", ".rar":
		return true
	}

	return false
}

func extract(ctx context.Context, root *os.Root, archive, dest string) error {
	f, err := root.Open(archive)
	if err != nil {
		return err
	}
	defer f.Close()

	format, input, err := archives.Identify(ctx, "", f)
	if err != nil {
		return fmt.Errorf("%w: %w", ErrUnusableArchive, err)
	}

	extractor, ok := format.(archives.Extractor)
	if !ok {
		return ErrUnusableArchive
	}

	remaining := int64(MaxBytes)
	return extractor.Extract(ctx, input, func(ctx context.Context, info archives.FileInfo) error {
		if err := ctx.Err(); err != nil {
			return err
		}

		// Rooting the name before cleaning it drops any leading "..".
		name := path.Clean("/" + strings.ReplaceAll(info.NameInArchive, `\`, "/"))
		target := path.Join(dest, name)
		if info.IsDir() {
			return root.MkdirAll(target, 0o755)
		}

		if !info.Mode().IsRegular() || info.LinkTarget != "" {
			return nil
		}

		if err := root.MkdirAll(path.Dir(target), 0o755); err != nil {
			return err
		}

		in, err := info.Open()
		if err != nil {
			return err
		}
		defer in.Close()

		n, err := writeFile(root, target, in, remaining)
		remaining -= n
		return err
	})
}

func writeFile(root *os.Root, name string, in io.Reader, limit int64) (int64, error) {
	out, err := root.Create(name)
	if err != nil {
		return 0, err
	}

	n, err := io.Copy(out, io.LimitReader(in, limit+1))
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	if err == nil && n > limit {
		err = errTooLarge
	}

	return n, err
}
