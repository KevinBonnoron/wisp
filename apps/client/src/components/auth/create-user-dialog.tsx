import { useForm } from '@tanstack/react-form';
import { type PropsWithChildren, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RegistrationStatus } from '@/clients/registration.client';
import { DialogActions, EMAIL_RE, FieldError, SubmitErrorBox } from '@/components/atoms/form-utils';
import { ToggleRow } from '@/components/atoms/toggle-row';
import { OIDCButtons, onAuthFormKeyDown } from '@/components/auth/oidc-button';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { refused } from '@/lib/form-errors';
import { type CreateUserInput, isEmailTaken } from '@/mutations/users';

interface Props extends PropsWithChildren {
  // An administrator adds someone else, and chooses their rights.
  byAdmin?: boolean;
  providers?: RegistrationStatus['providers'];
  onSubmit: (values: CreateUserInput) => Promise<void>;
}

export function CreateUserDialog({ byAdmin = false, children, providers, onSubmit }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: { name: '', email: '', password: '', isAdmin: false },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      try {
        await onSubmit({ name: value.name.trim(), email: value.email.trim(), password: value.password, role: value.isAdmin ? 'admin' : undefined });
        handleOpenChange(false);
      } catch (err) {
        if (isEmailTaken(err)) {
          formApi.setFieldMeta('email', refused(t('auth.create.emailTaken')));
        } else {
          setSubmitError(err instanceof Error ? err.message : String(err));
        }
      }
    },
  });

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      form.reset();
      setSubmitError(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          onKeyDown={providers?.length ? onAuthFormKeyDown : undefined}
          className="flex min-h-0 flex-col gap-5 max-sm:flex-1"
        >
          <DialogHeader>
            <DialogTitle>{t(byAdmin ? 'admin.users.add' : 'auth.create.title')}</DialogTitle>
          </DialogHeader>

          <DialogBody className="flex flex-col gap-5">
            {open && providers && <OIDCButtons providers={providers} register />}
            <form.Field name="name" validators={{ onChange: ({ value }) => (value.trim() ? undefined : t('auth.edit.displayNameRequired')) }}>
              {(field) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor={field.name}>{t('auth.edit.displayName')}</Label>
                  <Input id={field.name} autoComplete={byAdmin ? 'off' : 'name'} value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} autoFocus />
                  <FieldError field={field} />
                </div>
              )}
            </form.Field>

            <form.Field name="email" validators={{ onChange: ({ value }) => (EMAIL_RE.test(value.trim()) ? undefined : t('auth.edit.emailInvalid')) }}>
              {(field) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor={field.name}>{t('auth.edit.email')}</Label>
                  <Input id={field.name} type="email" autoComplete={byAdmin ? 'off' : 'email'} value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} placeholder={t('auth.create.emailPlaceholder')} />
                  <FieldError field={field} />
                </div>
              )}
            </form.Field>

            <form.Field name="password" validators={{ onChange: ({ value }) => (value.length >= 8 ? undefined : t('auth.create.passwordTooShort')) }}>
              {(field) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor={field.name}>{t('auth.create.password')}</Label>
                  <PasswordInput id={field.name} autoComplete="new-password" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} />
                  <FieldError field={field} />
                </div>
              )}
            </form.Field>

            {byAdmin ? (
              <div className="-mx-3">
                <form.Field name="isAdmin">{(field) => <ToggleRow label={t('admin.users.admin')} description={t('admin.users.adminHint')} checked={field.state.value} onChange={field.handleChange} />}</form.Field>
              </div>
            ) : null}
          </DialogBody>

          <SubmitErrorBox error={submitError} />

          <DialogActions form={form} cancelLabel={t('common.cancel')} submitLabel={t(byAdmin ? 'admin.users.addConfirm' : 'auth.create.create')} submittingLabel={t('auth.create.creating')} onCancel={() => handleOpenChange(false)} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
