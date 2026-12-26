import { Check, EyeOff, Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useShortcutCover } from '@/hooks/use-shortcut-cover';
import { relativeTime } from '@/lib/relative-time';
import type { AppShortcutRecord } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  shortcut: AppShortcutRecord;
  appName?: string;
  source: string;
  isStartPending?: boolean;
  selectionMode?: boolean;
  selected?: boolean;
}

export const ShortcutTile = forwardRef<HTMLButtonElement, Props>(function ShortcutTile({ shortcut, appName, source, isStartPending = false, selectionMode = false, selected = false, className, ...rest }, ref) {
  const { t, i18n } = useTranslation();
  const cover = useShortcutCover(shortcut, source);
  const subtitle = [appName, relativeTime(shortcut.lastLaunchedAt, i18n.language)].filter(Boolean).join(' · ');

  return (
    <button
      ref={ref}
      type="button"
      aria-label={selectionMode ? undefined : t('home.library.previewGame', { name: shortcut.name })}
      aria-pressed={selectionMode ? selected : undefined}
      className={cn('group block w-full text-left outline-none transition', isStartPending && 'opacity-70', shortcut.hidden && !selectionMode && 'opacity-50', className)}
      {...rest}
    >
      <span
        data-slot="card"
        className={cn('relative block aspect-[2/3] overflow-hidden rounded-lg bg-muted ring-offset-2 ring-offset-background', 'group-focus-visible:ring-2 group-focus-visible:ring-sky-400 group-data-[focused=true]:ring-2 group-data-[focused=true]:ring-sky-400', selectionMode && selected && 'ring-2 ring-primary')}
      >
        {cover.url ? <img src={cover.url} alt="" onError={cover.onError} className="absolute inset-0 h-full w-full object-cover" loading="lazy" /> : <span className="absolute inset-0 flex items-center justify-center text-3xl font-bold text-muted-foreground">{shortcut.name.slice(0, 1).toUpperCase()}</span>}

        {shortcut.hidden && !selectionMode ? (
          <span className="absolute bottom-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white">
            <EyeOff className="h-3.5 w-3.5" />
          </span>
        ) : null}

        {selectionMode ? (
          <span className={cn('absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border', selected ? 'border-primary bg-primary text-primary-foreground' : 'border-white/70 bg-black/40 text-transparent')}>
            <Check className="h-3.5 w-3.5" />
          </span>
        ) : null}
      </span>

      <span className="mt-2 block h-5 truncate text-sm font-medium leading-5">{shortcut.name}</span>
      <span className="flex h-4 items-center gap-1.5 text-xs text-muted-foreground">
        {isStartPending ? <Loader2 className="h-3 w-3 shrink-0 animate-spin" /> : null}
        <span className="truncate">{isStartPending ? t('home.progress.starting') : subtitle}</span>
      </span>
    </button>
  );
});
