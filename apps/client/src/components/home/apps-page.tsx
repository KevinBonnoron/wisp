import { useLiveQuery } from '@tanstack/react-db';
import { useNavigate } from '@tanstack/react-router';
import { AppWindow, SearchX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appsCollection, sessionsCollection } from '@/collections';
import { EmptyState } from '@/components/shell/empty-state';
import { LoadFailed } from '@/components/shell/load-failed';
import { PageHeader } from '@/components/shell/page-header';
import { useCatalog } from '@/hooks/use-catalog';
import { useResolvedApps } from '@/hooks/use-resolved-app';
import { matchesSearch } from '@/lib/app-spec';
import { useGamepadPage } from '@/lib/spatial-nav';
import type { AppRecord, SessionRecord } from '@/lib/types';
import { useUser } from '@/providers/auth-provider';
import { AppCatalog } from './add-app/add-app-page';
import { AddAppCard } from './add-app-card';
import { InstalledAppCard } from './installed-app-card';
import { SearchField } from './search-field';

const GRID_CLASS = 'grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] sm:gap-4';

export function AppsPage() {
  const isAdmin = useUser().role === 'admin';
  const { data: apps = [], isLoading } = useLiveQuery((q) => q.from({ a: appsCollection }));
  if (!isLoading && !apps.length && isAdmin) {
    return <AppCatalog apps={apps} />;
  }

  return <InstalledApps apps={apps} isLoading={isLoading} isAdmin={isAdmin} />;
}

function InstalledApps({ apps, isLoading, isAdmin }: { apps: AppRecord[]; isLoading: boolean; isAdmin: boolean }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const { data: sessions = [] } = useLiveQuery((q) => q.from({ s: sessionsCollection }));
  const { isPending: catalogPending, isLoadingError: catalogFailed, refetch: refetchCatalog } = useCatalog();
  const resolvedApps = useResolvedApps(apps);

  const visibleApps = useMemo(() => resolvedApps.filter(({ spec }) => spec && matchesSearch(spec, search, locale)).sort((a, b) => (a.spec && b.spec ? a.spec.name.localeCompare(b.spec.name, locale) : 0)), [resolvedApps, search, locale]);

  const sessionByApp = useMemo(() => {
    const map = new Map<string, SessionRecord>();
    for (const session of sessions) {
      if (session.status === 'starting' || session.status === 'ready' || session.status === 'stopping') {
        map.set(session.app, session);
      }
    }
    return map;
  }, [sessions]);

  useGamepadPage({ initialFocusKey: visibleApps[0] ? `app-${visibleApps[0].record.id}` : 'nav-apps' });

  return (
    <>
      <PageHeader title={t('nav.apps')}>{isLoading || apps.length > 0 ? <SearchField quiet search={search} setSearch={setSearch} placeholder={t('home.searchPlaceholder')} /> : null}</PageHeader>

      {isLoading || (apps.length > 0 && catalogPending) ? (
        <div className={GRID_CLASS}>
          {['a', 'b', 'c', 'd'].map((key) => (
            <div key={key} data-slot="card" className="animate-pulse rounded-xl border bg-card">
              <div className="aspect-[16/10]" />
              <div className="h-16" />
            </div>
          ))}
        </div>
      ) : apps.length === 0 ? (
        <EmptyState icon={AppWindow} title={t('home.apps.empty')} description={t('home.apps.emptyPlayer')} />
      ) : catalogFailed ? (
        <LoadFailed title={t('addApp.loadFailed')} onRetry={() => void refetchCatalog()} />
      ) : visibleApps.length === 0 ? (
        <EmptyState icon={SearchX} title={t('home.apps.noMatches')} />
      ) : (
        <div className={GRID_CLASS}>
          {visibleApps.map((resolved) => (
            <InstalledAppCard key={resolved.record.id} resolved={resolved} session={sessionByApp.get(resolved.record.id)} isAdmin={isAdmin} />
          ))}
          {isAdmin && !search ? <AddAppCard onClick={() => void navigate({ to: '/apps/add' })} /> : null}
        </div>
      )}
    </>
  );
}
