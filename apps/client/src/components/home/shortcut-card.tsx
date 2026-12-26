import { Eye, EyeOff, Play, Puzzle } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { doesFocusableExist, setFocus, useFocusable } from '@/lib/spatial-nav';
import type { AppShortcutRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { AppActionItem } from './app-action-item';
import { AppActionMenu } from './app-action-menu';
import { ShortcutTile } from './shortcut-tile';

interface Props {
  shortcut: AppShortcutRecord;
  appName?: string;
  source: string;
  isStartPending: boolean;
  selectionMode: boolean;
  selected: boolean;
  gridIndex: number;
  gridCols: number;
  gridIds: string[];
  previewed: boolean;
  onPreview: () => void;
  onLaunch: () => void;
  onToggleHidden: () => void;
  onManageMods?: () => void;
  onToggleSelect: () => void;
}

export function ShortcutCard({ shortcut, appName, source, isStartPending, selectionMode, selected, gridIndex, gridCols, gridIds, previewed, onPreview, onLaunch, onToggleHidden, onManageMods, onToggleSelect }: Props) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const onArrowPress = useShortcutGridNav(gridIndex, gridCols, gridIds);
  const focusKey = `shortcut-${shortcut.id}`;
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey, onArrowPress });
  const tile = (
    <ShortcutTile
      ref={ref}
      data-focused={focused || undefined}
      aria-current={!selectionMode && previewed ? 'true' : undefined}
      shortcut={shortcut}
      appName={appName}
      source={source}
      disabled={isStartPending}
      isStartPending={isStartPending}
      selectionMode={selectionMode}
      selected={selected}
      onClick={selectionMode ? onToggleSelect : onPreview}
    />
  );

  if (selectionMode) {
    return tile;
  }

  return (
    <AppActionMenu
      title={shortcut.name}
      focusKey={focusKey}
      focused={focused}
      open={menuOpen}
      onOpenChange={setMenuOpen}
      disabled={isStartPending}
      tile={
        <>
          {tile}
          <div
            data-slot="card"
            className={cn(
              'pointer-events-none invisible absolute inset-x-0 top-0 grid aspect-[2/3] place-items-center rounded-lg group-[:hover]/tile:visible group-has-[:focus-visible]/tile:visible pointer-coarse:visible pointer-fine:bg-black/40',
              previewed && 'group-[:hover]/tile:ring-2 ring-primary ring-offset-2 ring-offset-background',
            )}
          >
            <button
              type="button"
              aria-label={t('home.library.playGame', { name: shortcut.name })}
              disabled={isStartPending}
              onClick={onLaunch}
              className="pointer-events-auto flex size-12 cursor-pointer items-center justify-center rounded-full bg-white text-black shadow-lg outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-95 disabled:opacity-50 pointer-coarse:bg-black/60 pointer-coarse:text-white"
            >
              <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
            </button>
          </div>
        </>
      }
    >
      <AppActionItem icon={<Play />} label={t('home.library.play')} onSelect={onLaunch} />
      {onManageMods ? <AppActionItem icon={<Puzzle />} label={t('home.mods.menuLabel')} onSelect={onManageMods} /> : null}
      <AppActionItem icon={shortcut.hidden ? <Eye /> : <EyeOff />} label={shortcut.hidden ? t('home.library.show') : t('home.library.hide')} onSelect={onToggleHidden} />
    </AppActionMenu>
  );
}

// Explicit row/col navigation for the virtualized library grid. norigin's
// geometric fallback otherwise lands on arbitrary cards when rows are
// absolutely positioned. Returns false (handled) only when we move within
// the grid; boundaries fall through so the user can escape upward/sideways
// via norigin's default geometric pick.
function useShortcutGridNav(index: number, cols: number, ids: string[]) {
  return useCallback(
    (direction: string): boolean => {
      let target = -1;
      if (direction === 'left' && index % cols > 0) {
        target = index - 1;
      } else if (direction === 'right' && index % cols < cols - 1 && index + 1 < ids.length) {
        target = index + 1;
      } else if (direction === 'down' && index + cols < ids.length) {
        target = index + cols;
      } else if (direction === 'up' && index - cols >= 0) {
        target = index - cols;
      }

      if (target < 0) {
        return true;
      }

      const key = `shortcut-${ids[target]}`;
      // Card may be outside the virtualizer's overscan window. Scrolling into
      // view here would require knowing the row offset; for now, fall back to
      // norigin's default if the target is unmounted.
      if (!doesFocusableExist(key)) {
        return true;
      }

      setFocus(key);
      return false;
    },
    [index, cols, ids],
  );
}
