import { Files, Loader2, Play, Puzzle } from 'lucide-react';
import { type PropsWithChildren, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProfileMenu } from '@/components/auth/profile-menu';
import { Button } from '@/components/ui/button';
import type { ResolvedApp } from '@/hooks/use-resolved-app';
import { relativeTime } from '@/lib/relative-time';
import { useFocusable } from '@/lib/spatial-nav';
import type { AppShortcutRecord } from '@/lib/types';
import { useHasSidebar } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';
import { useLaunch } from '@/providers/launch-provider';
import { hasProfileFiles, ProfileFilesDialog } from './config/profile-files-dialog';
import { GameBackdrop } from './game-backdrop';
import { ModsDialog } from './mods-dialog';

export const RESUME_FOCUS_KEY = 'library-resume';

interface Props {
  shortcut: AppShortcutRecord;
  app?: ResolvedApp;
  moddable: boolean;
}

export function ResumeHero(requested: Props) {
  const [shown, setShown] = useState(requested);
  const [previous, setPrevious] = useState<Props>();
  const loading = requested.shortcut.id !== shown.shortcut.id;
  const { shortcut, app, moddable } = loading ? shown : requested;

  function reveal() {
    setPrevious(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : shown);
    setShown(requested);
  }
  const { t, i18n } = useTranslation();
  const { launchShortcut, pendingShortcutId } = useLaunch();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: RESUME_FOCUS_KEY });
  const isPending = pendingShortcutId === shortcut.id;
  const base = app?.catalogEntry?.spec;
  const lastPlayed = relativeTime(shortcut.lastLaunchedAt, i18n.language);
  const [panel, setPanel] = useState<'mods' | 'files' | null>(null);
  const filesButton = useRef<HTMLButtonElement>(null);
  const modsButton = useRef<HTMLButtonElement>(null);

  return (
    <HeroFrame className="pt-12">
      {previous && previous.shortcut.id !== requested.shortcut.id ? <GameBackdrop key={previous.shortcut.id} shortcut={previous.shortcut} app={previous.app} /> : null}
      <GameBackdrop key={shortcut.id} shortcut={shortcut} app={app} onRevealed={previous ? () => setPrevious(undefined) : undefined} />
      {loading ? <GameBackdrop key={requested.shortcut.id} shortcut={requested.shortcut} app={requested.app} onReady={reveal} /> : null}

      <div className="relative min-w-0">
        <div aria-live="polite">
          <p className="text-sm text-foreground/80">{lastPlayed ? t('home.library.lastPlayed', { time: lastPlayed }) : t('home.library.neverPlayed')}</p>
          <h2 title={shortcut.name} className="mt-1 mb-4 truncate text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
            {shortcut.name}
          </h2>
        </div>
        <div className="flex flex-wrap gap-2" inert={loading}>
          <Button ref={ref} size="lg" disabled={isPending} onClick={() => launchShortcut(shortcut.id)} data-focused={focused || undefined} className="ring-offset-2 ring-offset-background data-[focused=true]:ring-2 data-[focused=true]:ring-sky-400">
            {isPending ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />}
            {t(isPending ? 'home.progress.starting' : 'home.library.play')}
          </Button>
          {moddable ? (
            <Button ref={modsButton} size="lg" variant="secondary" onClick={() => setPanel('mods')}>
              <Puzzle /> {t('home.mods.menuLabel')}
            </Button>
          ) : null}
          {hasProfileFiles(base) ? (
            <Button ref={filesButton} size="lg" variant="secondary" onClick={() => setPanel('files')}>
              <Files /> {t('appConfig.files.menu')}
            </Button>
          ) : null}
        </div>
      </div>
      {panel === 'files' && base ? <ProfileFilesDialog appId={shortcut.app} base={base} onClose={() => setPanel(null)} triggerRef={filesButton} /> : null}
      {moddable ? <ModsDialog shortcut={panel === 'mods' ? shortcut : null} onClose={() => setPanel(null)} triggerRef={modsButton} /> : null}
    </HeroFrame>
  );
}

export function HeroFrame({ className, children }: PropsWithChildren<{ className?: string }>) {
  const { t } = useTranslation();
  const hasSidebar = useHasSidebar();
  return (
    <header className={cn('relative -mx-4 mb-4 flex min-h-[clamp(12rem,22vw,24rem)] items-end max-lg:portrait:min-h-64 overflow-hidden px-4 pb-6 -mt-4 md:-mx-8 md:px-8 md:-mt-6', className)}>
      <h1 className="sr-only">{t('nav.library')}</h1>
      {children}
      {hasSidebar ? null : (
        <div className="absolute right-4 top-4">
          <ProfileMenu side="bottom" compact />
        </div>
      )}
    </header>
  );
}
