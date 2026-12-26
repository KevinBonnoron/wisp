import { useLiveQuery } from '@tanstack/react-db';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AdminSession, adminDeleteSession, adminStopSession, listAdminSessions } from '@/clients/admin.client';
import { appsCollection } from '@/collections';
import { DataTableSkeleton } from '@/components/atoms/data-table';
import { SubmitErrorBox } from '@/components/atoms/form-utils';
import { ToolbarSelect } from '@/components/home/toolbar-select';
import { LoadFailed } from '@/components/shell/load-failed';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useResolvedApps } from '@/hooks/use-resolved-app';
import { useGamepadPage } from '@/lib/spatial-nav';
import type { AppRecord } from '@/lib/types';
import { type SessionRow, SessionsTable } from './sessions-table';

const FILTERS = ['all', 'active', 'past'] as const;
type StatusFilter = (typeof FILTERS)[number];
type PendingAction = { kind: 'stop' | 'delete'; session: SessionRow };

const NO_SESSIONS: AdminSession[] = [];
const NO_APPS: AppRecord[] = [];

export function SessionsPage() {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [pending, setPending] = useState<PendingAction | null>(null);
  useGamepadPage({ initialFocusKey: 'sessions-filter' });

  const {
    data: sessions = NO_SESSIONS,
    isPending,
    isLoadingError,
    refetch,
  } = useQuery({
    queryKey: ['admin-sessions', filter],
    queryFn: () => listAdminSessions(filter === 'all' ? undefined : filter),
    refetchInterval: ({ state }) => (state.status === 'error' && !state.data ? false : 5000),
    // Also render when nothing changed: the table shows how long ago things happened.
    notifyOnChangeProps: 'all',
  });
  const { data: apps = NO_APPS } = useLiveQuery((q) => q.from({ a: appsCollection }));
  const resolved = useResolvedApps(apps);
  const rows = useMemo(
    () =>
      sessions.map((session): SessionRow => {
        const app = resolved.find(({ record }) => record.id === session.appId);
        return { ...session, appName: app?.spec?.name ?? (session.appSlug || session.appId), iconUrl: app?.iconUrl };
      }),
    [sessions, resolved],
  );

  return (
    <>
      <PageHeader title={t('admin.title')}>
        <ToolbarSelect focusKey="sessions-filter" label={t('admin.columns.status')} value={filter} options={FILTERS.map((value) => ({ value, label: t(`admin.${value}`) }))} onChange={setFilter} className="w-40" />
      </PageHeader>
      {isPending ? (
        <DataTableSkeleton />
      ) : isLoadingError ? (
        <LoadFailed title={t('admin.loadFailed')} onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{t('admin.empty')}</p>
      ) : (
        <SessionsTable sessions={rows} onStop={(session) => setPending({ kind: 'stop', session })} onDelete={(session) => setPending({ kind: 'delete', session })} />
      )}
      {pending ? <ConfirmDialog key={pending.session.id} action={pending} onClose={() => setPending(null)} /> : null}
    </>
  );
}

function ConfirmDialog({ action: { kind, session }, onClose }: { action: PendingAction; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const isStop = kind === 'stop';
  const { mutate, isPending, error } = useMutation({
    mutationFn: () => (isStop ? adminStopSession(session.id) : adminDeleteSession(session.id)),
    onSuccess: () => {
      onClose();
      queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(isStop ? 'admin.stopConfirmTitle' : 'admin.deleteConfirmTitle')}</DialogTitle>
          <DialogDescription>{t(isStop ? 'admin.stopConfirmDescription' : 'admin.deleteConfirmDescription', { appSlug: session.appName })}</DialogDescription>
        </DialogHeader>
        <SubmitErrorBox error={error?.message ?? null} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t('common.cancel')}
          </Button>
          <Button variant="destructive" onClick={() => mutate()} disabled={isPending}>
            {t(isStop ? (isPending ? 'admin.stopping' : 'home.stop') : 'home.remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
