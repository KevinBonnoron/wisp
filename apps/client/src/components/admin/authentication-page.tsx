import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { HttpError } from 'universal-client';
import { type AuthenticationSettings, deleteOIDCProvider, getAuthentication, type OIDCInput, type OIDCProvider, saveOIDCProvider, updateAuthentication } from '@/clients/admin.client';
import { registrationStatusQuery } from '@/clients/registration.client';
import { ToggleRow } from '@/components/atoms/toggle-row';
import { ConfigField } from '@/components/home/config/config-field';
import { ConfigSection } from '@/components/home/config/config-section';
import { FocusableIconButton } from '@/components/home/focusable-icon-button';
import { LoadFailed } from '@/components/shell/load-failed';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { loginWithOIDC, OIDC_REDIRECT_URL } from '@/lib/oidc';
import { useFocusable, useGamepadPage } from '@/lib/spatial-nav';
import { TV_FOCUS } from '@/lib/utils';
import { useUser } from '@/providers/auth-provider';

const authenticationQuery = { queryKey: ['admin', 'authentication'], queryFn: getAuthentication, gcTime: 0 };
const providerSlots = ['oidc', 'oidc2', 'oidc3'];
const endpointFields = ['authURL', 'tokenURL', 'userInfoURL'] as const;

export function AuthenticationPage() {
  const { t } = useTranslation();
  const { data, isPending, refetch } = useQuery(authenticationQuery);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t('nav.authentication')} />
      {isPending ? <div className="h-60 animate-pulse rounded-xl bg-muted" /> : data ? <AuthenticationForm saved={data} /> : <LoadFailed title={t('admin.authentication.loadFailed')} onRetry={() => void refetch()} />}
    </div>
  );
}

function AuthenticationForm({ saved: { passwordEnabled, canDisablePassword, providers } }: { saved: AuthenticationSettings }) {
  const { t } = useTranslation();
  const user = useUser();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string>();
  const [removing, setRemoving] = useState<OIDCProvider>();
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState<string>();
  const verification = useRef<AbortController | null>(null);
  useEffect(() => () => verification.current?.abort(), []);

  const available = providerSlots.find((slot) => !providers.some((provider) => provider.name === slot));
  const provider = providers.find((item) => item.name === editing);
  const busy = saving || !!verifying;
  const passwordLocked = busy || (passwordEnabled && (!!editing || !canDisablePassword));
  const passwordFocus = useFocusable<HTMLButtonElement>({ focusKey: 'auth-password', focusable: !passwordLocked });
  useGamepadPage({ initialFocusKey: !passwordLocked ? 'auth-password' : available ? 'auth-add' : `auth-verify-${providers[0]?.name}` });

  async function save(request: Promise<AuthenticationSettings>, invalidMessage?: string) {
    setSaving(true);
    try {
      const updated = await request;
      queryClient.setQueryData(authenticationQuery.queryKey, updated);
      setEditing(undefined);
      setRemoving(undefined);
      toast.success(t('admin.authentication.saved'));
    } catch (error) {
      toast.error(error instanceof HttpError && error.status === 400 && invalidMessage ? invalidMessage : t('admin.authentication.saveFailed'));
      await queryClient.invalidateQueries({ queryKey: authenticationQuery.queryKey });
    } finally {
      void queryClient.invalidateQueries({ queryKey: registrationStatusQuery.queryKey });
      setSaving(false);
    }
  }

  async function verify(name: string) {
    const controller = new AbortController();
    verification.current = controller;
    setVerifying(name);
    try {
      await loginWithOIDC(name, { signal: controller.signal, link: true });
      const refreshed = await queryClient.fetchQuery(authenticationQuery);
      if (refreshed.providers.some((item) => item.name === name && item.verified)) {
        toast.success(t('admin.authentication.verified'));
      } else {
        toast.error(t('admin.authentication.verifyFailed', { email: user.email }));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          toast.error(error instanceof DOMException && error.name === 'NotAllowedError' ? t('auth.oidc.popupBlocked') : t('admin.authentication.verifyFailed', { email: user.email }));
        }
        await queryClient.invalidateQueries({ queryKey: authenticationQuery.queryKey });
      }
    } finally {
      void queryClient.invalidateQueries({ queryKey: registrationStatusQuery.queryKey });
      setVerifying(undefined);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <ConfigSection title={t('admin.authentication.methods')}>
        <div className="p-1">
          <ToggleRow
            ref={passwordFocus.ref}
            focused={passwordFocus.focused}
            label={t('admin.authentication.password')}
            description={t(!passwordEnabled ? 'admin.authentication.locked' : canDisablePassword ? 'admin.authentication.passwordOff' : 'admin.authentication.needsVerification')}
            checked={passwordEnabled}
            disabled={passwordLocked}
            onChange={(enabled) => void save(updateAuthentication(enabled), enabled ? undefined : t('admin.authentication.verificationExpired'))}
          />
        </div>
      </ConfigSection>
      <ConfigSection
        title="OpenID Connect (OIDC)"
        action={
          passwordEnabled && available && !editing ? (
            <ProviderAction focusKey="auth-add" disabled={busy} onClick={() => setEditing(available)}>
              <Plus /> {t('admin.authentication.add')}
            </ProviderAction>
          ) : null
        }
      >
        <RedirectURI />
        {passwordEnabled && editing ? (
          <ProviderForm key={`${editing}-${provider?.linked}`} provider={provider} saving={saving} onCancel={() => setEditing(undefined)} onSave={(input) => void save(saveOIDCProvider(editing, input), t(input.authURL ? 'admin.authentication.manualFailed' : 'admin.authentication.providerFailed'))} />
        ) : (
          <>
            {providers.map((item) => (
              <div key={item.name} className="flex flex-wrap items-center gap-2 border-t px-4 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-medium wrap-anywhere">{item.displayName}</p>
                  <p className="truncate text-xs text-muted-foreground">{item.issuer || item.authURL}</p>
                </div>
                {!passwordEnabled ? null : item.verified ? (
                  <span className="flex items-center gap-1.5 text-xs">
                    <CheckCircle2 className="size-4 text-emerald-500" /> {t('admin.authentication.verified')}
                  </span>
                ) : (
                  <ProviderAction focusKey={`auth-verify-${item.name}`} disabled={busy} onClick={() => void verify(item.name)}>
                    <ShieldCheck /> <span className="truncate">{verifying === item.name ? t('admin.authentication.verifying') : t('admin.authentication.verify', { provider: item.displayName })}</span>
                  </ProviderAction>
                )}
                {passwordEnabled && (
                  <div className="flex items-center">
                    <FocusableIconButton variant="ghost" focusKey={`auth-edit-${item.name}`} label={t('admin.authentication.edit', { provider: item.displayName })} disabled={busy} onClick={() => setEditing(item.name)}>
                      <Pencil />
                    </FocusableIconButton>
                    <FocusableIconButton variant="ghost" className="remove-action" focusKey={`auth-remove-${item.name}`} label={t('admin.authentication.remove', { provider: item.displayName })} disabled={busy} onClick={() => setRemoving(item)}>
                      <Trash2 />
                    </FocusableIconButton>
                  </div>
                )}
              </div>
            ))}
            {passwordEnabled && providers.some((item) => !item.verified) && <p className="border-t px-4 py-3 text-xs text-muted-foreground wrap-anywhere">{t('admin.authentication.verifyHint', { email: user.email })}</p>}
          </>
        )}
      </ConfigSection>
      {passwordEnabled && removing && (
        <Dialog open onOpenChange={(open) => !open && !saving && setRemoving(undefined)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="wrap-anywhere">{t('admin.authentication.removeTitle', { provider: removing.displayName })}</DialogTitle>
              <DialogDescription>{t('admin.authentication.removeHint')}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={saving} onClick={() => setRemoving(undefined)}>
                {t('common.cancel')}
              </Button>
              <Button variant="destructive" disabled={saving} onClick={() => void save(deleteOIDCProvider(removing.name))}>
                {t('admin.authentication.removeConfirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function ProviderAction({ focusKey, disabled, onClick, children }: { focusKey: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey, focusable: !disabled });
  return (
    <Button ref={ref} data-focused={focused || undefined} className={`max-w-full ${TV_FOCUS}`} type="button" size="sm" variant="outline" disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

interface ProviderFormProps {
  provider?: OIDCProvider;
  saving: boolean;
  onSave: (input: OIDCInput) => void;
  onCancel: () => void;
}

function ProviderForm({ provider, saving, onSave, onCancel }: ProviderFormProps) {
  const { t } = useTranslation();
  const [manual, setManual] = useState(!!provider && !provider.issuer);
  const [issuer, setIssuer] = useState(provider?.issuer ?? '');
  const [clientId, setClientId] = useState(provider?.clientId ?? '');
  const [endpoints, setEndpoints] = useState({ authURL: provider?.authURL ?? '', tokenURL: provider?.tokenURL ?? '', userInfoURL: provider?.userInfoURL ?? '' });
  const sameIdentity = provider && clientId.trim() === provider.clientId && (manual ? !provider.issuer && endpointFields.every((key) => endpoints[key].trim() === provider[key]) : issuer.trim().replace(/\/\.well-known\/openid-configuration\/?$/, '') === provider.issuer);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onSave({
      displayName: String(fields.get('displayName')).trim(),
      issuer: manual ? '' : issuer.trim(),
      clientId: clientId.trim(),
      clientSecret: String(fields.get('clientSecret')),
      ...(manual && { authURL: endpoints.authURL.trim(), tokenURL: endpoints.tokenURL.trim(), userInfoURL: endpoints.userInfoURL.trim() }),
    });
  }

  return (
    <form className="space-y-4 border-t p-4" onSubmit={submit}>
      <fieldset disabled={saving} className="grid min-w-0 gap-4">
        <ConfigField id="displayName" label={t('admin.authentication.providerName')} hint={t('admin.authentication.providerNameHint')}>
          <Input id="displayName" name="displayName" autoComplete="off" defaultValue={provider?.displayName} required pattern=".*\S.*" />
        </ConfigField>
        {provider?.linked && <p className="text-sm text-muted-foreground">{t('admin.authentication.identityLocked')}</p>}
        {!manual && (
          <ConfigField id="issuer" label={t('admin.authentication.issuer')} hint={t('admin.authentication.issuerHint')}>
            <Input id="issuer" type="url" pattern="https://.+" placeholder="https://id.example.com" autoComplete="off" required readOnly={provider?.linked} value={issuer} onChange={(event) => setIssuer(event.target.value)} />
          </ConfigField>
        )}
        {!provider?.linked && (
          <Button type="button" variant="link" size="sm" className="h-auto justify-self-start p-0" aria-expanded={manual} onClick={() => setManual(!manual)}>
            {t(manual ? 'admin.authentication.automatic' : 'admin.authentication.manual')}
          </Button>
        )}
        {manual &&
          endpointFields.map((field) => (
            <ConfigField key={field} id={field} label={t(`admin.authentication.${field}`)}>
              <Input id={field} type="url" pattern="https://.+" placeholder="https://" autoComplete="off" required readOnly={provider?.linked} value={endpoints[field]} onChange={(event) => setEndpoints({ ...endpoints, [field]: event.target.value })} />
            </ConfigField>
          ))}
        <div className="grid gap-4 sm:grid-cols-2">
          <ConfigField id="clientId" label={t('admin.authentication.clientId')}>
            <Input id="clientId" autoComplete="off" required pattern=".*\S.*" readOnly={provider?.linked} value={clientId} onChange={(event) => setClientId(event.target.value)} />
          </ConfigField>
          <ConfigField id="clientSecret" label={t('admin.authentication.clientSecret')} hint={provider ? t(sameIdentity ? 'admin.authentication.keepSecret' : 'admin.authentication.replaceSecret') : undefined}>
            <PasswordInput id="clientSecret" name="clientSecret" required={!sameIdentity} autoComplete="new-password" />
          </ConfigField>
        </div>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={saving}>
          {t(saving ? 'common.saving' : provider ? 'common.save' : 'admin.authentication.activate')}
        </Button>
      </div>
    </form>
  );
}

function RedirectURI() {
  const { t } = useTranslation();
  async function copy() {
    try {
      await navigator.clipboard.writeText(OIDC_REDIRECT_URL);
      toast.success(t('admin.authentication.copied'));
    } catch {
      toast.error(t('admin.authentication.copyFailed'));
    }
  }

  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="text-muted-foreground">{t('admin.authentication.callback')}</p>
        <code className="select-all break-all">{OIDC_REDIRECT_URL}</code>
      </div>
      <FocusableIconButton variant="ghost" focusKey="auth-copy" label={t('admin.authentication.copy')} onClick={copy}>
        <Copy />
      </FocusableIconButton>
    </div>
  );
}
