import { useLiveQuery } from '@tanstack/react-db';
import { useForm } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { ArrowLeft, KeyRound, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { allowsPasswordAuth, registrationStatusQuery } from '@/clients/registration.client';
import { usersCollection } from '@/collections';
import { EMAIL_RE, SubmitErrorBox } from '@/components/atoms/form-utils';
import { ToggleRow } from '@/components/atoms/toggle-row';
import { ChangePasswordDialog } from '@/components/auth/change-password-dialog';
import { displayLabel, UserAvatar } from '@/components/auth/user-avatar';
import { ConfigField } from '@/components/home/config/config-field';
import { ConfigSection } from '@/components/home/config/config-section';
import { FocusableIconButton } from '@/components/home/focusable-icon-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { refused } from '@/lib/form-errors';
import { useGamepadPage } from '@/lib/spatial-nav';
import type { UserRecord } from '@/lib/types';
import { isEmailTaken, updateProfile, updateUser } from '@/mutations/users';
import { useUser } from '@/providers/auth-provider';
import { DeleteUserDialog } from './delete-user-dialog';

export function UserPage({ userId }: { userId: string }) {
  const { data: users = [], isLoading } = useLiveQuery((q) => q.from({ u: usersCollection }));
  if (isLoading) {
    return null;
  }

  const user = users.find(({ id }) => id === userId);
  return user ? <UserForm key={user.id} user={user} /> : <Navigate to="/admin/users" replace />;
}

function UserForm({ user }: { user: UserRecord }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const onClose = () => void navigate({ to: '/admin/users' });
  const isMe = user.id === useUser().id;
  const canChangePassword = allowsPasswordAuth(useQuery(registrationStatusQuery).data);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  useGamepadPage({ initialFocusKey: 'user-back' });

  const form = useForm({
    defaultValues: { name: user.name, email: user.email, isAdmin: user.role === 'admin', password: '' },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      try {
        const identity = { name: value.name.trim(), email: value.email.trim() };
        if (isMe) {
          const updated = await updateProfile(user.id, identity);
          if (updated.email !== user.email) {
            void navigate({ to: '/logout' });
            return;
          }
        } else {
          await updateUser(user.id, { ...identity, role: value.isAdmin ? 'admin' : 'player', password: canChangePassword ? value.password : '' });
        }
        onClose();
      } catch (err) {
        if (isEmailTaken(err)) {
          formApi.setFieldMeta('email', refused(t('auth.create.emailTaken')));
        } else {
          setSubmitError(err instanceof Error ? err.message : String(err));
        }
      }
    },
  });

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="mx-auto flex max-w-3xl flex-col gap-8"
      >
        <header className="flex items-center gap-3">
          <FocusableIconButton focusKey="user-back" type="button" variant="ghost" label={t('common.back')} onClick={onClose}>
            <ArrowLeft className="h-5 w-5" />
          </FocusableIconButton>
          <UserAvatar user={user} className="h-12 w-12 shrink-0 text-base shadow-none" />
          <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight">{displayLabel(user)}</h1>
        </header>

        <ConfigSection title={t('admin.users.account')}>
          <div className="flex flex-col gap-5 p-4">
            <form.Field name="name" validators={{ onChange: ({ value }) => (value.trim() ? undefined : t('auth.edit.displayNameRequired')) }}>
              {(field) => (
                <ConfigField id={field.name} label={t('auth.edit.displayName')} error={field.state.meta.errors[0]}>
                  <Input id={field.name} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
                </ConfigField>
              )}
            </form.Field>
            <form.Field name="email" validators={{ onChange: ({ value }) => (EMAIL_RE.test(value.trim()) ? undefined : t('auth.edit.emailInvalid')) }}>
              {(field) => (
                <ConfigField id={field.name} label={t('auth.edit.email')} hint={isMe ? t('auth.edit.emailSignsOut') : undefined} error={field.state.meta.errors[0]}>
                  <Input id={field.name} type="email" autoComplete="off" value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
                </ConfigField>
              )}
            </form.Field>
            {canChangePassword && isMe && (
              <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setDialogOpen(true)}>
                <KeyRound /> {t('auth.profile.changePassword')}
              </Button>
            )}
            {canChangePassword && !isMe && (
              <form.Field name="password" validators={{ onChange: ({ value }) => (!value || value.length >= 8 ? undefined : t('auth.create.passwordTooShort')) }}>
                {(field) => (
                  <ConfigField id={field.name} label={t('auth.changePassword.newPassword')} hint={t('admin.users.passwordHint')} error={field.state.meta.errors[0]}>
                    <PasswordInput id={field.name} autoComplete="new-password" value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
                  </ConfigField>
                )}
              </form.Field>
            )}
          </div>
        </ConfigSection>

        <ConfigSection title={t('admin.users.rights')}>
          <div className="p-1">
            <form.Field name="isAdmin">{(field) => <ToggleRow label={t('admin.users.admin')} description={t('admin.users.adminHint')} checked={field.state.value} disabled={isMe} onChange={field.handleChange} />}</form.Field>
          </div>
        </ConfigSection>

        <SubmitErrorBox error={submitError} />

        <footer className="z-10 flex flex-wrap items-center justify-end gap-2 border-t bg-background py-4 md:sticky md:bottom-0 md:-mb-8">
          {isMe ? null : (
            <Button type="button" variant="ghost" className="remove-action mr-auto max-sm:w-full max-sm:justify-start" onClick={() => setDialogOpen(true)}>
              <Trash2 className="h-4 w-4" /> {t('admin.users.delete')}
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <form.Subscribe selector={(state) => [state.canSubmit, state.isSubmitting] as const}>
            {([canSubmit, isSubmitting]) => (
              <Button type="submit" disabled={!canSubmit || isSubmitting}>
                {t(isSubmitting ? 'common.saving' : 'common.save')}
              </Button>
            )}
          </form.Subscribe>
        </footer>
      </form>
      {isMe && canChangePassword && <ChangePasswordDialog open={dialogOpen} onOpenChange={setDialogOpen} />}
      {!isMe && <DeleteUserDialog user={dialogOpen ? user : null} onClose={() => setDialogOpen(false)} />}
    </>
  );
}
