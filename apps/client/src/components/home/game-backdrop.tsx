import { useLayoutEffect, useState } from 'react';
import type { ResolvedApp } from '@/hooks/use-resolved-app';
import { useShortcutCover } from '@/hooks/use-shortcut-cover';
import { steamArtUrl } from '@/lib/shortcut-icon';
import type { AppShortcutRecord, FeatureShortcuts } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  shortcut: AppShortcutRecord;
  app?: ResolvedApp;
  onReady?: () => void;
  onRevealed?: () => void;
}

export function GameBackdrop({ shortcut, app, onReady, onRevealed }: Props) {
  const source = (app?.spec?.features?.shortcuts as FeatureShortcuts | undefined)?.provider ?? '';
  const landscape = source === 'steam' ? steamArtUrl(shortcut.externalId, 'library_hero.jpg') : shortcut.iconUrls?.[0]?.backdropUrl;
  const [failed, setFailed] = useState<string>();
  const cover = useShortcutCover(shortcut, source);
  const wide = landscape && landscape !== failed;
  const url = wide ? landscape : cover.url;
  const [loaded, setLoaded] = useState<string>();

  useLayoutEffect(() => {
    if (!url || loaded === url) {
      onReady?.();
    }
  }, [url, loaded, onReady]);

  return (
    <div aria-hidden="true" onAnimationEnd={onRevealed} className={cn('pointer-events-none absolute inset-0 overflow-hidden bg-background', onReady && 'opacity-0', onRevealed && 'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150')}>
      <div className="absolute inset-0 bg-linear-to-br from-primary/10 via-primary/20 to-background" />
      {url ? (
        <img
          src={url}
          alt=""
          decoding="sync"
          onLoad={() => setLoaded(url)}
          onError={wide ? () => setFailed(landscape) : cover.onError}
          className={wide ? 'absolute inset-y-0 right-0 h-full w-full object-cover object-[50%_20%] lg:w-4/5 lg:mask-l-from-65%' : 'absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-3xl'}
        />
      ) : null}
      <div className="absolute inset-0 bg-linear-to-r from-background via-background/75 via-25% to-transparent to-75%" />
      <div className="absolute inset-0 bg-linear-to-t from-background from-1% via-background/65 via-45% to-transparent sm:via-background/20" />
    </div>
  );
}
