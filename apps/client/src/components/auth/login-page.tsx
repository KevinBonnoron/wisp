import { useLiveQuery } from '@tanstack/react-db';
import { useQuery } from '@tanstack/react-query';
import { Loader2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { registrationStatusQuery } from '@/clients/registration.client';
import { usersCollection } from '@/collections';
import { PwaInstallBanner } from '@/components/atoms/pwa-install-banner';
import { CreateUserDialog } from '@/components/auth/create-user-dialog';
import { OIDCButtons } from '@/components/auth/oidc-button';
import { PasswordPrompt } from '@/components/auth/password-prompt';
import { UserTile } from '@/components/auth/user-tile';
import { Button } from '@/components/ui/button';
import { useFocusable, useGamepadPage } from '@/lib/spatial-nav';
import type { UserRecord } from '@/lib/types';
import { cn, TV_FOCUS } from '@/lib/utils';
import { type CreateUserInput, createUser } from '@/mutations/users';
import { useAuth } from '@/providers/auth-provider';

const CREATE_USER_FOCUS_KEY = 'login-create-user';

export function LoginPage() {
  const { t } = useTranslation();
  const { loginWithPassword } = useAuth();
  const [selectedUser, setSelectedUser] = useState<UserRecord | null>(null);

  const { data: registration, isError, refetch } = useQuery(registrationStatusQuery);
  const local = registration?.passwordEnabled === true;
  const canRegister = local && registration.canRegister;
  const { data: users } = useLiveQuery((q) => (local ? q.from({ users: usersCollection }) : undefined));

  const firstProfile = local && users?.[0];
  const firstProvider = !local && registration?.providers[0];
  const firstFocusKey = firstProfile ? `login-user-${firstProfile.id}` : canRegister ? CREATE_USER_FOCUS_KEY : firstProvider ? `oidc-${firstProvider.name}` : null;
  useGamepadPage({ initialFocusKey: isError && !registration ? 'login-retry' : firstFocusKey });
  const { ref: createUserRef, focused: createUserFocused } = useFocusable<HTMLButtonElement>({ focusKey: CREATE_USER_FOCUS_KEY, focusable: canRegister });
  const { ref: retryRef, focused: retryFocused } = useFocusable<HTMLButtonElement>({ focusKey: 'login-retry', focusable: isError && !registration });

  async function handleCreateUser(input: CreateUserInput) {
    await createUser(input);
    await loginWithPassword(input.email, input.password);
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-12 p-8">
      {registration ? (
        <header className="text-center">
          <h1 className="text-5xl font-black tracking-tight">{t(local ? 'auth.login.title' : 'auth.oidc.title')}</h1>
          <p className="mt-2 text-muted-foreground">{t(local ? 'auth.login.subtitle' : 'auth.oidc.subtitle')}</p>
        </header>
      ) : isError ? (
        <div className="flex flex-col items-center gap-4">
          <p role="alert">{t('auth.login.loadFailed')}</p>
          <Button ref={retryRef} data-focused={retryFocused || undefined} className={cn('border border-transparent', TV_FOCUS)} onClick={() => void refetch()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : (
        <Loader2 className="size-6 animate-spin text-muted-foreground" aria-label={t('auth.login.loading')} />
      )}

      <main className="flex flex-wrap items-start justify-center gap-4 empty:hidden">
        {local && users?.map((u) => <UserTile key={u.id} user={u} onClick={() => setSelectedUser(u)} />)}
        {canRegister && (
          <CreateUserDialog providers={registration.providers} onSubmit={handleCreateUser}>
            <button
              ref={createUserRef}
              type="button"
              data-focused={createUserFocused || undefined}
              className={cn('group flex flex-col items-center gap-3 rounded-2xl p-6 transition', 'hover:scale-[1.04] focus-visible:scale-[1.04] focus-visible:outline-none', 'data-[focused=true]:scale-[1.04] data-[focused=true]:outline-none')}
            >
              <div className="flex h-32 w-32 items-center justify-center rounded-full border-2 border-dashed border-white/20 text-white/40 transition group-hover:border-white/40 group-hover:text-white/60 group-focus-visible:border-white/60 group-data-[focused=true]:border-sky-400 group-data-[focused=true]:text-white/80">
                <UserPlus className="h-12 w-12" />
              </div>
              <span className="text-xl font-medium text-muted-foreground">{t('auth.login.newProfile')}</span>
            </button>
          </CreateUserDialog>
        )}
        {registration && !local && <OIDCButtons providers={registration.providers} />}
      </main>

      {local && (
        <PasswordPrompt
          user={selectedUser}
          providers={registration.providers}
          onOpenChange={(open) => !open && setSelectedUser(null)}
          onSubmit={async (password) => {
            if (!selectedUser) {
              return;
            }

            await loginWithPassword(selectedUser.email || selectedUser.name, password);
          }}
        />
      )}

      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <PwaInstallBanner />
      </div>

      <footer className="fixed bottom-3 right-4 text-xs text-muted-foreground/60">{t('auth.login.version', { version: __APP_VERSION__, date: formatBuildDate(__BUILD_DATE__) })}</footer>
    </div>
  );
}

function formatBuildDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return iso;
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
