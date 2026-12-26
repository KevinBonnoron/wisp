import { useQuery } from '@tanstack/react-query';
import { ServerOff } from 'lucide-react';
import { type PropsWithChildren, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { appShortcutsCollection, appsCollection, catalogSourcesCollection, sessionsCollection, shortcutPreferencesCollection, usersCollection } from '@/collections';
import { EmptyState } from '@/components/shell/empty-state';
import { Button } from '@/components/ui/button';
import { useFocusable, useGamepadPage } from '@/lib/spatial-nav';

const COLLECTIONS = [usersCollection, appsCollection, sessionsCollection, appShortcutsCollection, shortcutPreferencesCollection, catalogSourcesCollection];
const RETRY_INTERVAL_MS = 3000;

const failedCollections = () => COLLECTIONS.filter(({ status }) => status === 'error');
const isUnreachable = () => failedCollections().length > 0;

function subscribe(onChange: () => void) {
  const unsubscribes = COLLECTIONS.map((collection) => collection.on('status:change', onChange));
  return () => {
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
  };
}

export function ServerGuard({ children }: PropsWithChildren) {
  return useSyncExternalStore(subscribe, isUnreachable) ? <ServerUnreachable /> : children;
}

function ServerUnreachable() {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLAnchorElement>({ focusKey: 'server-reopen' });
  useGamepadPage({ initialFocusKey: 'server-reopen' });
  useQuery({
    queryKey: ['server-recovery'],
    queryFn: async () => {
      await Promise.all(failedCollections().map((collection) => collection.reload()));
      return true;
    },
    refetchInterval: RETRY_INTERVAL_MS,
    retry: false,
  });

  return (
    <main role="alert" className="flex min-h-dvh items-center justify-center">
      <EmptyState icon={ServerOff} title={t('server.unreachable')} description={t('server.unreachableHint')}>
        <Button asChild>
          {/* The service worker serves every other page from its cache, which hides certificate warnings and proxy logins. */}
          <a ref={ref} href="/api/reconnect" data-focused={focused || undefined}>
            {t('server.reopen')}
          </a>
        </Button>
      </EmptyState>
    </main>
  );
}
