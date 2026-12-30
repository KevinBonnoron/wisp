import { useForm } from '@tanstack/react-form';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RegistrationStatus } from '@/clients/registration.client';
import { FieldError, SubmitErrorBox } from '@/components/atoms/form-utils';
import { OIDCButtons, onAuthFormKeyDown } from '@/components/auth/oidc-button';
import { VirtualKeyboard } from '@/components/auth/virtual-keyboard';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { isBadRequest, refused } from '@/lib/form-errors';
import { avatarUrl } from '@/lib/pb';
import { useIsCursorless } from '@/lib/spatial-nav';
import { getAvatarBackground } from '@/lib/themes';
import type { UserRecord } from '@/lib/types';

interface Props {
  user: UserRecord | null;
  providers: RegistrationStatus['providers'];
  onSubmit: (password: string) => Promise<void>;
  onOpenChange: (open: boolean) => void;
}

export function PasswordPrompt({ user, providers, onSubmit, onOpenChange }: Props) {
  const { t } = useTranslation();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const label = user?.name || user?.email || t('common.user');
  const avatar = user ? avatarUrl(user) : null;
  const showVirtualKeyboard = useIsCursorless();

  const form = useForm({
    defaultValues: { password: '' },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      try {
        await onSubmit(value.password);
      } catch (err) {
        if (isBadRequest(err)) {
          formApi.setFieldMeta('password', refused(t('auth.password.wrong')));
        } else {
          setSubmitError(t('auth.password.loginFailed'));
        }
      }
    },
  });

  useEffect(() => {
    if (user) {
      form.reset();
      setSubmitError(null);
      const hasTouchInput = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
      if (!showVirtualKeyboard && (!hasTouchInput || providers.length === 0)) {
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
  }, [user, showVirtualKeyboard, providers.length, form]);

  return (
    <Dialog open={user !== null} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-sm:overflow-y-auto sm:max-w-sm"
        onOpenAutoFocus={
          showVirtualKeyboard
            ? (e) => {
                e.preventDefault();
              }
            : undefined
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
          onKeyDown={providers.length ? onAuthFormKeyDown : undefined}
          className="flex shrink-0 flex-col gap-5"
        >
          <DialogHeader className="items-center text-center">
            <Avatar className="h-20 w-20" style={{ background: getAvatarBackground(user?.theme) }}>
              {avatar ? <AvatarImage src={avatar} alt={label} /> : null}
              <AvatarFallback className="bg-transparent text-2xl font-semibold text-white">{label.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{t(providers.length ? 'auth.oidc.chooseMethod' : 'auth.password.enterToContinue')}</DialogDescription>
          </DialogHeader>

          {user && <OIDCButtons providers={providers} profileId={user.id} />}

          <form.Field name="password" validators={{ onChange: ({ value }) => (value ? undefined : t('auth.password.required')) }}>
            {(field) => (
              <div className="flex flex-col gap-2">
                <Label htmlFor={field.name}>{t('auth.password.title')}</Label>
                <PasswordInput ref={inputRef} id={field.name} autoComplete="current-password" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} placeholder="••••••••" />
                <FieldError field={field} />
              </div>
            )}
          </form.Field>

          <SubmitErrorBox error={submitError} />

          <form.Subscribe selector={(s) => [s.isSubmitting, s.isSubmitting || s.isPristine || !s.canSubmit] as const}>
            {([isSubmitting, submitDisabled]) =>
              showVirtualKeyboard ? (
                <VirtualKeyboard
                  onChar={(c) => form.setFieldValue('password', (p) => p + c)}
                  onBackspace={() => form.setFieldValue('password', (p) => p.slice(0, -1))}
                  onSubmit={() => form.handleSubmit()}
                  onCancel={() => onOpenChange(false)}
                  submitDisabled={submitDisabled}
                  submitLabel={isSubmitting ? t('auth.password.signingIn') : t('auth.password.keyboardSubmit')}
                  cancelLabel={t('auth.password.keyboardCancel')}
                  shiftLabel={t('auth.password.keyboardShift')}
                  spaceLabel={t('auth.password.keyboardSpace')}
                  backspaceLabel={t('auth.password.keyboardBackspace')}
                />
              ) : (
                <DialogFooter>
                  <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={submitDisabled}>
                    {isSubmitting ? t('auth.password.signingIn') : t('auth.password.signIn')}
                  </Button>
                </DialogFooter>
              )
            }
          </form.Subscribe>
        </form>
      </DialogContent>
    </Dialog>
  );
}
