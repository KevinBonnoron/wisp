import { useRouter } from '@tanstack/react-router';
import { Link2, Loader2, LogIn, UserPlus } from 'lucide-react';
import { type ComponentProps, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { RegistrationStatus } from '@/clients/registration.client';
import { Button } from '@/components/ui/button';
import { loginWithOIDC } from '@/lib/oidc';
import { useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';
import { useAuth } from '@/providers/auth-provider';

interface Props {
  providers: RegistrationStatus['providers'];
  profileId?: string;
  register?: boolean;
  link?: boolean;
}

// Spatial navigation pauses inside dialogs. The virtual keyboard handles its own arrows first.
export function onAuthFormKeyDown(event: KeyboardEvent<HTMLFormElement>) {
  if (event.defaultPrevented || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) {
    return;
  }
  const controls = event.currentTarget.elements;
  const step = event.key === 'ArrowDown' ? 1 : -1;
  for (let i = Array.prototype.indexOf.call(controls, event.target) + step; i >= 0 && i < controls.length; i += step) {
    const control = controls[i];
    if (control instanceof HTMLElement && control.tabIndex >= 0 && !control.matches(':disabled')) {
      event.preventDefault();
      control.focus();
      return;
    }
  }
}

function errorKey(error: unknown, { profileId, register, link }: Props) {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'auth.oidc.popupBlocked';
  }
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('oidc_profile_mismatch')) {
    return link ? 'auth.oidc.emailMismatch' : 'auth.oidc.profileMismatch';
  }
  if (message.includes('oidc_link_required')) {
    return profileId || register ? 'auth.oidc.linkRequired' : 'auth.oidc.contactAdmin';
  }
  if (message.includes('oidc_registration_closed')) {
    return 'auth.oidc.registrationClosed';
  }
  if (message.includes('oidc_email_unverified')) {
    return 'auth.oidc.emailUnverified';
  }
  if (message.includes('oidc_account_exists')) {
    return 'auth.oidc.accountExists';
  }
  if (message.includes('oidc_profile_missing')) {
    return 'auth.oidc.profileMissing';
  }
  if (message.includes('oidc_already_linked')) {
    return 'auth.oidc.alreadyLinked';
  }
  return link ? 'auth.oidc.linkFailed' : 'auth.oidc.loginFailed';
}

export function OIDCButtons(props: Props) {
  const { providers, profileId, register, link } = props;
  const { t } = useTranslation();
  const { user } = useAuth();
  const router = useRouter();
  const controller = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => () => controller.current?.abort(), []);

  if (!providers.length) {
    return null;
  }

  async function signIn({ name, displayName }: Props['providers'][number]) {
    if (controller.current) {
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPending(name);
    setError(undefined);
    try {
      await loginWithOIDC(name, { signal: request.signal, link, profileId, register });
      if (link) {
        toast.success(t('auth.oidc.linked', { provider: displayName }));
      }
      // A refreshed session for the same profile doesn't trigger AuthProvider's profile switch.
      if (user) {
        void router.invalidate();
      }
    } catch (err) {
      if (!request.signal.aborted && !(err instanceof DOMException && err.name === 'AbortError')) {
        setError(t(errorKey(err, props), { provider: displayName }));
      }
    } finally {
      setPending(undefined);
      controller.current = null;
    }
  }

  const standalone = !profileId && !register && !link;
  const Icon = link ? Link2 : register ? UserPlus : LogIn;
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', link ? 'items-start sm:col-span-2' : 'text-center', standalone && 'max-w-sm')}>
      {profileId && <Divider />}
      {providers.map((provider) => (
        <OIDCButton key={provider.name} name={provider.name} variant={standalone ? 'default' : 'outline'} size={standalone ? 'lg' : link ? 'sm' : 'default'} className={cn(standalone && 'border-transparent py-3 text-base')} aria-disabled={!!pending} aria-busy={pending === provider.name} onClick={() => signIn(provider)}>
          {pending === provider.name ? <Loader2 className="animate-spin" /> : <Icon />}
          {t(link ? 'auth.oidc.link' : register ? 'auth.oidc.register' : 'auth.oidc.login', { provider: provider.displayName })}
        </OIDCButton>
      ))}
      {link && user && <p className="text-xs text-muted-foreground wrap-anywhere">{t('auth.oidc.linkHint', { email: user.email })}</p>}
      {error && (
        <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
          {error}
        </p>
      )}
      {register && <Divider />}
    </div>
  );
}

function OIDCButton({ name, className, ...props }: ComponentProps<typeof Button>) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `oidc-${name}` });
  return <Button {...props} ref={ref} type="button" className={cn('h-auto max-w-full border whitespace-normal wrap-anywhere aria-disabled:opacity-60', TV_FOCUS, className)} data-focused={focused || undefined} />;
}

function Divider() {
  const { t } = useTranslation();
  return <div className="flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{t('auth.oidc.or')}</div>;
}
