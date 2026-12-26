import { useLiveQuery } from '@tanstack/react-db';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { allowsPasswordAuth, registrationStatusQuery } from '@/clients/registration.client';
import { usersCollection } from '@/collections';
import { DataTableSkeleton } from '@/components/atoms/data-table';
import { CreateUserDialog } from '@/components/auth/create-user-dialog';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { useFocusable, useGamepadPage } from '@/lib/spatial-nav';
import type { UserRecord } from '@/lib/types';
import { TV_FOCUS } from '@/lib/utils';
import { createUser } from '@/mutations/users';
import { DeleteUserDialog } from './delete-user-dialog';
import { UsersTable } from './users-table';

const NO_USERS: UserRecord[] = [];

export function UsersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: users = NO_USERS, isLoading } = useLiveQuery((q) => q.from({ u: usersCollection }));
  const [deleting, setDeleting] = useState<UserRecord | null>(null);
  const canAdd = allowsPasswordAuth(useQuery(registrationStatusQuery).data);
  const { ref: addRef, focused: addFocused } = useFocusable<HTMLButtonElement>({ focusKey: 'user-add', focusable: canAdd });
  useGamepadPage({ initialFocusKey: canAdd ? 'user-add' : users[0] ? `user-${users[0].id}` : null });

  return (
    <>
      <PageHeader title={t('nav.users')}>
        {canAdd && (
          <CreateUserDialog byAdmin onSubmit={createUser}>
            <Button ref={addRef} data-focused={addFocused || undefined} className={TV_FOCUS}>
              <UserPlus /> {t('admin.users.add')}
            </Button>
          </CreateUserDialog>
        )}
      </PageHeader>
      {isLoading ? <DataTableSkeleton /> : <UsersTable users={users} onEdit={(user) => void navigate({ to: '/admin/users/$userId', params: { userId: user.id } })} onDelete={setDeleting} />}
      <DeleteUserDialog user={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
