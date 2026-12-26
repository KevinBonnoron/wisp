import { useLayoutEffect, useRef, useState } from 'react';

// Height of the name and subtitle under a cover, margin included.
const CAPTION_HEIGHT = 44;

export function useLibraryColumns() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }

    setWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const isNarrow = width < 600;
  const minTile = isNarrow ? 130 : 150;
  const gap = isNarrow ? 12 : 16;
  const rowGap = gap + 6;
  const count = Math.max(1, Math.floor((width + gap) / (minTile + gap)));
  const tileWidth = width > 0 ? (width - (count - 1) * gap) / count : 160;
  return { ref, count, gap, rowGap, rowHeight: tileWidth * 1.5 + CAPTION_HEIGHT + rowGap };
}
