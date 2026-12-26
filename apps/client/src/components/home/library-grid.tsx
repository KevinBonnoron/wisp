import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useMemo, useState } from 'react';
import { ModsDialog } from '@/components/home/mods-dialog';
import { ShortcutCard } from '@/components/home/shortcut-card';
import { useLibraryColumns } from '@/hooks/use-library-columns';
import type { ResolvedApp } from '@/hooks/use-resolved-app';
import type { AppShortcutRecord, FeatureShortcuts } from '@/lib/types';
import { setShortcutHidden } from '@/mutations/shortcuts';
import { useLaunch } from '@/providers/launch-provider';

interface Props {
  shortcuts: AppShortcutRecord[];
  resolvedApps: ResolvedApp[];
  showAppName: boolean;
  selectionMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (shortcutId: string) => void;
  moddable?: Set<string>;
  previewId?: string;
  onPreview: (shortcutId: string) => void;
}

export function LibraryGrid({ shortcuts, resolvedApps, showAppName, selectionMode, selectedIds, onToggleSelect, moddable, previewId, onPreview }: Props) {
  const { launchShortcut, pendingShortcutId } = useLaunch();
  const resolvedById = useMemo(() => new Map(resolvedApps.map((r) => [r.record.id, r])), [resolvedApps]);
  const [modding, setModding] = useState<AppShortcutRecord | null>(null);
  const { ref: containerRef, count: cols, gap, rowGap, rowHeight } = useLibraryColumns();
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) {
      return;
    }

    const update = () => setScrollMargin(el.getBoundingClientRect().top + window.scrollY);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [containerRef]);
  const rowCount = Math.ceil(shortcuts.length / cols);
  const allIds = useMemo(() => shortcuts.map((s) => s.id), [shortcuts]);

  const virtualizer = useWindowVirtualizer({
    count: rowCount,
    estimateSize: () => rowHeight,
    overscan: 4,
    scrollMargin,
  });

  return (
    <div ref={containerRef} className="relative w-full" style={{ height: `${virtualizer.getTotalSize()}px` }}>
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const start = virtualRow.index * cols;
        const rowShortcuts = shortcuts.slice(start, start + cols);
        return (
          <div
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            className="absolute left-0 right-0 grid"
            style={{ top: 0, transform: `translateY(${virtualRow.start - scrollMargin}px)`, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${gap}px`, paddingBottom: `${rowGap}px` }}
          >
            {rowShortcuts.map((shortcut, colIdx) => {
              const spec = resolvedById.get(shortcut.app)?.spec;
              const feature = spec?.features?.shortcuts as FeatureShortcuts | undefined;
              const flatIndex = start + colIdx;
              return (
                <ShortcutCard
                  key={shortcut.id}
                  shortcut={shortcut}
                  appName={showAppName ? spec?.name : undefined}
                  source={feature?.provider ?? ''}
                  isStartPending={pendingShortcutId === shortcut.id}
                  selectionMode={selectionMode}
                  selected={selectedIds.has(shortcut.id)}
                  gridIndex={flatIndex}
                  gridCols={cols}
                  gridIds={allIds}
                  previewed={previewId === shortcut.id}
                  onPreview={() => onPreview(shortcut.id)}
                  onLaunch={() => launchShortcut(shortcut.id)}
                  onToggleHidden={() => void setShortcutHidden(shortcut.id, !shortcut.hidden)}
                  onManageMods={moddable?.has(shortcut.id) ? () => setModding(shortcut) : undefined}
                  onToggleSelect={() => onToggleSelect(shortcut.id)}
                />
              );
            })}
          </div>
        );
      })}
      <ModsDialog shortcut={modding} onClose={() => setModding(null)} />
    </div>
  );
}
