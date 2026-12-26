import { Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { columnHelper, DataTable } from '@/components/atoms/data-table';
import { displayLabel, UserAvatar } from '@/components/auth/user-avatar';
import { FocusableIconButton } from '@/components/home/focusable-icon-button';
import type { UserRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useUser } from '@/providers/auth-provider';

const helper = columnHelper<UserRecord>();
const columns = helper.columns([
  helper.accessor(displayLabel, { id: 'name', cell: ({ row }) => <Identity user={row.original} /> }),
  helper.accessor('email', { cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span> }),
  helper.accessor('role', { cell: ({ getValue }) => <Role role={getValue()} /> }),
  helper.accessor('created', { cell: ({ getValue }) => <Day date={getValue()} /> }),
]);

interface Props {
  users: UserRecord[];
  onEdit: (user: UserRecord) => void;
  onDelete: (user: UserRecord) => void;
}

export function UsersTable({ users, onEdit, onDelete }: Props) {
  const { t } = useTranslation();
  const me = useUser();

  return (
    <DataTable
      columns={columns}
      labels={t('admin.users.columns', { returnObjects: true })}
      classNames={{ email: 'max-md:hidden', role: 'max-sm:hidden', created: 'max-lg:hidden' }}
      rows={users}
      rowId={(user) => user.id}
      initialSort={{ id: 'name', desc: false }}
      actions={(user) => {
        const name = displayLabel(user);
        const isMe = user.id === me.id;
        return (
          <>
            <FocusableIconButton focusKey={`user-${user.id}`} variant="ghost" label={t('admin.users.edit', { name })} onClick={() => onEdit(user)}>
              <Pencil />
            </FocusableIconButton>
            <FocusableIconButton focusKey={`user-delete-${user.id}`} variant="ghost" className={cn('remove-action', isMe && 'invisible')} disabled={isMe} label={t('admin.users.deleteAria', { name })} onClick={() => onDelete(user)}>
              <Trash2 />
            </FocusableIconButton>
          </>
        );
      }}
    />
  );
}

function Identity({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
  const me = useUser();
  return (
    <div className="flex items-center gap-3">
      <UserAvatar user={user} className="h-8 w-8 shrink-0 text-xs shadow-none" />
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">
          {displayLabel(user)}
          {user.id === me.id ? <span className="font-normal text-muted-foreground"> ({t('admin.users.you')})</span> : null}
        </p>
        <p className="text-xs text-muted-foreground wrap-anywhere md:hidden">{user.email}</p>
        {user.role === 'admin' ? <p className="text-xs text-muted-foreground sm:hidden">{t('admin.users.admin')}</p> : null}
      </div>
    </div>
  );
}

function Role({ role }: { role: UserRecord['role'] }) {
  const { t } = useTranslation();
  return <span className={cn(role !== 'admin' && 'text-muted-foreground')}>{t(role === 'admin' ? 'admin.users.admin' : 'admin.users.player')}</span>;
}

function Day({ date }: { date: string }) {
  const { i18n } = useTranslation();
  return <span className="whitespace-nowrap text-muted-foreground">{new Date(date).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}</span>;
}
