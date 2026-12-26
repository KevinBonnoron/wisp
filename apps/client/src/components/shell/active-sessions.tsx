import { useLiveQuery } from '@tanstack/react-db';
import { Square } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appsCollection, sessionsCollection } from '@/collections';
import { AppIcon } from '@/components/atoms/app-icon';
import { SessionStatusLabel } from '@/components/home/session-status-label';
import { StopSessionDialog } from '@/components/home/stop-session-action';
import { resumeSession, TakeoverDialog } from '@/components/home/takeover-action';
import { useResolvedApp } from '@/hooks/use-resolved-app';
import { useFocusable } from '@/lib/spatial-nav';
import type { AppRecord, SessionRecord } from '@/lib/types';
import { cn, TV_FOCUS } from '@/lib/utils';
import { useLaunch } from '@/providers/launch-provider';

type Variant = 'sidebar' | 'rail' | 'bar';

export function ActiveSessions({ variant }: { variant: Variant }) {
  const { t } = useTranslation();
  const { data: sessions = [] } = useLiveQuery((q) => q.from({ s: sessionsCollection }));
  const { data: apps = [] } = useLiveQuery((q) => q.from({ a: appsCollection }));
  const active = sessions.filter((s) => s.status === 'starting' || s.status === 'ready' || s.status === 'stopping');
  if (active.length === 0) {
    return null;
  }

  return (
    <section aria-label={t('home.activeSessions')} className="flex flex-col gap-2">
      {variant === 'sidebar' ? <h2 className="px-3 text-xs font-medium text-muted-foreground">{t('home.activeSessions')}</h2> : null}
      {active.map((session) => (
        <ActiveSession key={session.id} session={session} app={apps.find((a) => a.id === session.app)} variant={variant} />
      ))}
    </section>
  );
}

function ActiveSession({ session, app, variant }: { session: SessionRecord; app: AppRecord | undefined; variant: Variant }) {
  const { t } = useTranslation();
  const { openSession } = useLaunch();
  const resolved = useResolvedApp(app);
  const name = resolved?.spec?.name ?? app?.slug ?? '';
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `session-${session.id}` });
  const rail = variant === 'rail';

  return (
    <div className={cn('flex items-center gap-1', variant === 'bar' ? 'rounded-xl border bg-popover p-1.5 shadow-lg' : 'rounded-lg bg-accent/50 transition hover:bg-accent')}>
      <button
        ref={ref}
        type="button"
        disabled={session.status !== 'ready'}
        onClick={() => resumeSession(session, openSession, () => setTakeoverOpen(true))}
        aria-label={t('home.resume', { name })}
        data-focused={focused || undefined}
        className={cn('flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-transparent p-2 text-left outline-none transition', rail && 'justify-center', TV_FOCUS)}
      >
        <AppIcon src={resolved?.iconUrl} name={name} className="h-7 w-7" />
        <span className={cn('min-w-0 flex-1', rail && 'hidden')}>
          <span className="block truncate text-sm font-medium">{name}</span>
          <SessionStatusLabel status={session.status} />
        </span>
      </button>
      {!rail && session.status !== 'stopping' ? <SessionStop sessionId={session.id} name={name} sidebar={variant === 'sidebar'} /> : null}
      <TakeoverDialog sessionId={session.id} appName={name} open={takeoverOpen} onOpenChange={setTakeoverOpen} />
    </div>
  );
}

function SessionStop({ sessionId, name, sidebar }: { sessionId: string; name: string; sidebar: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `session-stop-${sessionId}` });

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('home.stopSession', { name })}
        data-focused={focused || undefined}
        className={cn('flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-muted-foreground outline-none transition hover:bg-destructive/15 hover:text-destructive', sidebar && 'mr-1.5', TV_FOCUS)}
      >
        <Square className="size-4" />
      </button>
      <StopSessionDialog sessionId={sessionId} appName={name} open={open} onOpenChange={setOpen} />
    </>
  );
}
