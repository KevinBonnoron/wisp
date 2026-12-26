import { useLiveQuery } from '@tanstack/react-db';
import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Box, CheckCircle2, FolderGit2, SearchX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appsCollection } from '@/collections';
import { EmptyState } from '@/components/shell/empty-state';
import { LoadFailed } from '@/components/shell/load-failed';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCatalog, useCatalogSources } from '@/hooks/use-catalog';
import { matchesSearch } from '@/lib/app-spec';
import { moveFocusWithArrows } from '@/lib/arrow-focus';
import { useFocusable, useGamepadPage, useGamepadShortcut } from '@/lib/spatial-nav';
import type { AppRecord } from '@/lib/types';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn, TV_FOCUS } from '@/lib/utils';
import { AppConfigDialog } from '../config/app-config-dialog';
import { FilterTabs } from '../filter-tabs';
import { FocusableIconButton } from '../focusable-icon-button';
import { SearchField } from '../search-field';
import { ToolbarSelect } from '../toolbar-select';
import { CatalogCard } from './catalog-card';
import { Repositories } from './repositories';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3 sm:gap-4';
const CATEGORY_ORDER = new Map([
  ['launcher', 0],
  ['emulator', 1],
  ['browser', 2],
]);
const ALL = '*';

export function AddAppPage() {
  const { data: apps = [], isLoading } = useLiveQuery((q) => q.from({ a: appsCollection }));
  return <AppCatalog apps={apps} isLoading={isLoading} />;
}

export function AppCatalog({ apps, isLoading = false }: { apps: AppRecord[]; isLoading?: boolean }) {
  const firstInstall = !isLoading && apps.length === 0;
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(ALL);
  const compact = useMediaQuery('(max-width: 899px)');
  const { data: entries = [], isPending, isLoadingError, refetch } = useCatalog();
  const catalog = useMemo(() => {
    if (!apps.length) {
      return entries;
    }
    const installed = new Set(apps.map((app) => app.slug));
    return entries.filter((entry) => !installed.has(entry.slug));
  }, [apps, entries]);
  const tabs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { spec } of catalog) {
      const key = spec.category || 'other';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const rank = (key: string) => CATEGORY_ORDER.get(key) ?? CATEGORY_ORDER.size;
    const categories = [...counts.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, locale));
    return [{ value: ALL, label: t('addApp.all'), count: catalog.length }, ...categories.map((value) => ({ value, label: t(`addApp.categories.${value}`, { defaultValue: value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ') }), count: counts.get(value) }))];
  }, [catalog, locale, t]);
  const active = tabs.some((tab) => tab.value === category) ? category : ALL;
  const visible = useMemo(() => catalog.filter(({ spec }) => (active === ALL || (spec.category || 'other') === active) && matchesSearch(spec, search, locale)).sort((a, b) => a.spec.name.localeCompare(b.spec.name, locale)), [catalog, active, search, locale]);
  const cycle = (step: number) => {
    const current = tabs.findIndex((tab) => tab.value === active);
    setCategory(tabs[(current + step + tabs.length) % tabs.length].value);
  };
  useGamepadShortcut('l1', () => cycle(-1));
  useGamepadShortcut('r1', () => cycle(1));
  useGamepadPage({ initialFocusKey: visible.length ? `catalog-${visible[0].slug}` : 'search-input' });

  useEffect(() => {
    if (firstInstall) {
      return;
    }
    const back = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !(event.target instanceof HTMLInputElement)) {
        void navigate({ to: '/apps' });
      }
    };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [firstInstall, navigate]);

  return (
    <>
      {firstInstall && !compact ? <h1 className="mb-5 text-2xl font-semibold tracking-tight">{t('addApp.first')}</h1> : null}
      <header className="mb-5 flex items-center gap-x-4 gap-y-3 max-[900px]:flex-wrap">
        {firstInstall ? null : (
          <FocusableIconButton focusKey="catalog-back" label={t('common.back')} variant="ghost" className="-ml-2 cursor-pointer text-muted-foreground" onClick={() => void navigate({ to: '/apps' })}>
            <ArrowLeft />
          </FocusableIconButton>
        )}
        {!firstInstall || compact ? <h1 className={cn('min-w-0 flex-1 text-lg font-semibold leading-tight tracking-tight min-[900px]:sr-only', !firstInstall && '-ml-2')}>{t(firstInstall ? 'addApp.first' : 'home.apps.add')}</h1> : null}
        {compact ? null : <FilterTabs label={t('addApp.filter')} tabs={tabs} value={active} onChange={setCategory} />}
        <div className="ml-auto flex min-w-0 items-center gap-1 max-[900px]:order-last max-[900px]:basis-full min-[900px]:w-64">
          {compact ? <ToolbarSelect focusKey="catalog-filter" label={t('addApp.filter')} options={tabs} value={active} onChange={setCategory} className="w-[45%] max-w-44" /> : null}
          <SearchField quiet search={search} setSearch={setSearch} placeholder={t(compact ? 'home.searchKeyboard.title' : 'home.searchPlaceholder')} />
        </div>
        <CatalogActions />
      </header>
      {isLoadingError ? (
        <LoadFailed title={t('addApp.loadFailed')} onRetry={() => void refetch()} />
      ) : isPending || isLoading ? (
        <div className={GRID}>
          {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
            <div key={key} data-slot="card" className="h-32 animate-pulse rounded-xl border bg-card" />
          ))}
        </div>
      ) : entries.length > 0 && !catalog.length ? (
        <EmptyState icon={CheckCircle2} title={t('addApp.allInstalled')} />
      ) : !visible.length ? (
        <EmptyState icon={SearchX} title={t('home.apps.noMatches')} />
      ) : (
        <div className={GRID}>
          {visible.map((entry) => (
            <CatalogCard key={entry.slug} entry={entry} />
          ))}
        </div>
      )}
    </>
  );
}

function CatalogActions() {
  const { t } = useTranslation();
  const custom = useFocusable<HTMLButtonElement>({ focusKey: 'catalog-custom' });
  const [creating, setCreating] = useState(false);
  const repos = useFocusable<HTMLButtonElement>({ focusKey: 'catalog-repos' });
  const { data: sources = [] } = useCatalogSources();
  const failed = sources.filter((source) => source.enabled && source.fetchError).length;
  const actionClass = cn('cursor-pointer border border-transparent text-muted-foreground max-xl:size-9 max-xl:px-0', TV_FOCUS);

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button ref={custom.ref} data-focused={custom.focused || undefined} variant="ghost" className={actionClass} onClick={() => setCreating(true)}>
            <Box aria-hidden="true" />
            <span className="max-xl:sr-only">{t('addApp.custom')}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('addApp.custom')}</TooltipContent>
      </Tooltip>
      {creating ? <AppConfigDialog onClose={() => setCreating(false)} triggerRef={custom.ref} /> : null}
      <Dialog>
        <Tooltip>
          <TooltipTrigger asChild>
            <DialogTrigger asChild>
              <Button ref={repos.ref} data-focused={repos.focused || undefined} variant="ghost" className={actionClass} aria-label={t('repositories.manage')}>
                {failed ? <AlertTriangle className="text-destructive" aria-hidden="true" /> : <FolderGit2 aria-hidden="true" />}
                <span className="max-xl:sr-only">{t('repositories.title')}</span>
              </Button>
            </DialogTrigger>
          </TooltipTrigger>
          <TooltipContent>{failed ? t('repositories.unreachable', { count: failed }) : t('repositories.manage')}</TooltipContent>
        </Tooltip>
        <DialogContent onKeyDown={moveFocusWithArrows}>
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>{t('repositories.title')}</DialogTitle>
            <DialogDescription>{t('repositories.description')}</DialogDescription>
          </DialogHeader>
          <Repositories />
        </DialogContent>
      </Dialog>
    </div>
  );
}
