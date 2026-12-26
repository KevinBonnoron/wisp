import { Square, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AdminSession } from '@/clients/admin.client';
import { AppIcon } from '@/components/atoms/app-icon';
import { columnHelper, DataTable } from '@/components/atoms/data-table';
import { FocusableIconButton } from '@/components/home/focusable-icon-button';
import { SessionStatusLabel } from '@/components/home/session-status-label';
import { relativeTime } from '@/lib/relative-time';

export interface SessionRow extends AdminSession {
  appName: string;
  iconUrl?: string;
}

const helper = columnHelper<SessionRow>();
const columns = helper.columns([
  helper.accessor('appName', { id: 'app', cell: ({ row }) => <SessionApp session={row.original} /> }),
  helper.accessor(userLabel, { id: 'user', cell: ({ getValue }) => <span className="wrap-anywhere">{getValue()}</span> }),
  helper.accessor('status', { cell: ({ getValue }) => <SessionStatusLabel status={getValue()} className="text-sm" /> }),
  helper.accessor('created', { id: 'started', sortDescFirst: true, cell: ({ getValue }) => <Ago date={getValue()} /> }),
  helper.accessor('updated', { sortDescFirst: true, cell: ({ getValue }) => <Ago date={getValue()} /> }),
]);

interface Props {
  sessions: SessionRow[];
  onStop: (session: SessionRow) => void;
  onDelete: (session: SessionRow) => void;
}

export function SessionsTable({ sessions, onStop, onDelete }: Props) {
  const { t } = useTranslation();

  return (
    <DataTable
      columns={columns}
      labels={t('admin.columns', { returnObjects: true })}
      classNames={{ user: 'max-sm:hidden', status: 'max-sm:hidden', started: 'max-md:hidden', updated: 'max-lg:hidden' }}
      rows={sessions}
      rowId={(session) => session.id}
      initialSort={{ id: 'started', desc: true }}
      actions={(session) => {
        if (session.status === 'stopping') {
          return null;
        }
        return session.status === 'stopped' || session.status === 'failed' ? (
          <FocusableIconButton focusKey={`admin-session-${session.id}`} variant="ghost" className="remove-action" label={t('admin.delete')} onClick={() => onDelete(session)}>
            <Trash2 />
          </FocusableIconButton>
        ) : (
          <FocusableIconButton focusKey={`admin-session-${session.id}`} variant="ghost" className="hover:text-destructive" label={t('admin.stop')} onClick={() => onStop(session)}>
            <Square />
          </FocusableIconButton>
        );
      }}
    />
  );
}

function userLabel(session: SessionRow): string {
  return session.userName || session.userEmail || '—';
}

function SessionApp({ session }: { session: SessionRow }) {
  return (
    <div className="flex items-center gap-3">
      <AppIcon src={session.iconUrl} name={session.appName} className="h-8 w-8" />
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{session.appName}</p>
        <p className="text-xs text-muted-foreground wrap-anywhere sm:hidden">{userLabel(session)}</p>
        <SessionStatusLabel status={session.status} className="sm:hidden" />
      </div>
    </div>
  );
}

function Ago({ date }: { date: string }) {
  const { i18n } = useTranslation();
  return <span className="whitespace-nowrap text-muted-foreground">{relativeTime(date, i18n.language)}</span>;
}
