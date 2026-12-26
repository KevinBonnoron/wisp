import { useForm } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { allowsPasswordAuth, registrationStatusQuery } from '@/clients/registration.client';
import { EMAIL_RE } from '@/components/atoms/form-utils';
import { ConfigField } from '@/components/home/config/config-field';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { refused } from '@/lib/form-errors';
import { isEmailTaken, updateProfile } from '@/mutations/users';
import { useUser } from '@/providers/auth-provider';
import { AvatarEditor } from './avatar-editor';
import { ChangePasswordDialog } from './change-password-dialog';
import { OIDCButtons } from './oidc-button';

const FORM_ID = 'profile-identity';

export function ProfileIdentity() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useUser();
  const canChangeEmail = user.role === 'admin';
  const { data: registration } = useQuery(registrationStatusQuery);
  const canChangePassword = allowsPasswordAuth(registration);
  const [passwordOpen, setPasswordOpen] = useState(false);

  const form = useForm({
    defaultValues: { name: user.name, email: user.email },
    onSubmit: async ({ value, formApi }) => {
      try {
        const { name, email } = await updateProfile(user.id, { name: value.name.trim(), ...(canChangeEmail ? { email: value.email.trim() } : {}) });
        formApi.reset({ name, email });
        // A new e-mail revokes every token of the account, this one included.
        if (email !== user.email) {
          navigate({ to: '/logout' });
        }
      } catch (err) {
        if (isEmailTaken(err)) {
          formApi.setFieldMeta('email', refused(t('auth.create.emailTaken')));
        } else {
          toast.error(t('auth.edit.saveFailed'), { id: 'profile-error' });
        }
      }
    },
  });

  return (
    <div>
      <PageHeader title={t('auth.edit.title')}>
        <form.Subscribe selector={({ values, canSubmit, isSubmitting }) => [values.name !== user.name || values.email !== user.email, canSubmit, isSubmitting] as const}>
          {([isChanged, canSubmit, isSubmitting]) => (
            <Button type="submit" form={FORM_ID} disabled={!canSubmit || isSubmitting} className={isChanged ? undefined : 'invisible max-md:hidden'}>
              {t(isSubmitting ? 'common.saving' : 'common.save')}
            </Button>
          )}
        </form.Subscribe>
      </PageHeader>

      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault();
          form.handleSubmit();
        }}
        className="flex items-start gap-6 max-sm:flex-col"
      >
        <AvatarEditor />
        <div className="grid w-full flex-1 gap-4 sm:grid-cols-2 sm:pt-3">
          <form.Field name="name" validators={{ onChange: ({ value }) => (value.trim() ? undefined : t('auth.edit.displayNameRequired')) }}>
            {(field) => (
              <ConfigField id={field.name} label={t('auth.edit.displayName')} error={field.state.meta.errors[0]}>
                <Input id={field.name} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
              </ConfigField>
            )}
          </form.Field>
          <form.Field name="email" validators={{ onChange: ({ value }) => (EMAIL_RE.test(value.trim()) ? undefined : t('auth.edit.emailInvalid')) }}>
            {(field) => (
              <ConfigField id={field.name} label={t('auth.edit.email')} hint={t(canChangeEmail ? 'auth.edit.emailSignsOut' : 'auth.edit.emailLocked')} error={field.state.meta.errors[0]}>
                <Input id={field.name} type="email" autoComplete="email" disabled={!canChangeEmail} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
              </ConfigField>
            )}
          </form.Field>
          {canChangePassword && (
            <Button type="button" variant="outline" size="sm" className="justify-self-start sm:col-span-2" onClick={() => setPasswordOpen(true)}>
              <KeyRound /> {t('auth.profile.changePassword')}
            </Button>
          )}
          {canChangePassword && registration && <OIDCButtons providers={registration.providers} link />}
        </div>
      </form>
      {canChangePassword && <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />}
    </div>
  );
}
