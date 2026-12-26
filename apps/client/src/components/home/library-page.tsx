import { useLiveQuery } from '@tanstack/react-db';
import { Link } from '@tanstack/react-router';
import { Eye, EyeOff, Gamepad2, SearchX, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appsCollection } from '@/collections';
import { LibraryGrid } from '@/components/home/library-grid';
import { LibraryGridSkeleton } from '@/components/home/library-grid-skeleton';
import { EmptyState } from '@/components/shell/empty-state';
import { PageHeader } from '@/components/shell/page-header';
import { Button } from '@/components/ui/button';
import { useLibraryShortcuts } from '@/hooks/use-library-shortcuts';
import { useModdable } from '@/hooks/use-mods';
import { useResolvedApps } from '@/hooks/use-resolved-app';
import { useFocusable, useGamepadPage, useGamepadShortcut } from '@/lib/spatial-nav';
import { setShortcutsHidden } from '@/mutations/shortcuts';
import { useUser } from '@/providers/auth-provider';
import { type FilterTab, FilterTabs } from './filter-tabs';
import { compareShortcuts, useLibrarySort } from './library-sort';
import { LibraryViewMenu } from './library-view-menu';
import { HeroFrame, RESUME_FOCUS_KEY, ResumeHero } from './resume-hero';
import { SearchField } from './search-field';

const ALL = 'all';

function EmptyLibrary({ hasApps }: { hasApps: boolean }) {
  const { t } = useTranslation();
  const isAdmin = useUser().role === 'admin';
  return (
    <>
      <PageHeader title={t('nav.library')} />
      <EmptyState icon={Gamepad2} title={t('home.library.empty')} description={t(hasApps || isAdmin ? 'home.library.emptyDescription' : 'home.apps.emptyPlayer')}>
        {hasApps || isAdmin ? <LibraryAppsLink hasApps={hasApps} /> : null}
      </EmptyState>
    </>
  );
}

function LibraryAppsLink({ hasApps }: { hasApps: boolean }) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLAnchorElement>({ focusKey: 'library-apps' });
  return (
    <Button asChild>
      <Link ref={ref} data-focused={focused || undefined} to="/apps">
        {t(hasApps ? 'home.library.goToApps' : 'home.apps.add')}
      </Link>
    </Button>
  );
}

export function LibraryPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { data: shortcuts, isLoading: shortcutsLoading } = useLibraryShortcuts();
  const { data: apps = [], isLoading: appsLoading } = useLiveQuery((q) => q.from({ a: appsCollection }));
  const isLoading = shortcutsLoading || appsLoading;
  const resolvedApps = useResolvedApps(apps);
  const moddable = useModdable();
  const [previewId, setPreviewId] = useState<string | null>(null);

  const [sort, setSort] = useLibrarySort();
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState(ALL);
  const [platformFilter, setPlatformFilter] = useState(ALL);
  const [showHidden, setShowHidden] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const listed = useMemo(() => shortcuts.filter((shortcut) => showHidden || !shortcut.hidden), [shortcuts, showHidden]);
  const sources = useMemo<FilterTab[]>(() => {
    const counts = new Map<string, number>();
    for (const shortcut of listed) {
      counts.set(shortcut.app, (counts.get(shortcut.app) ?? 0) + 1);
    }
    return resolvedApps
      .filter(({ record }) => counts.has(record.id))
      .map(({ record, spec }) => ({ value: record.id, label: spec?.name ?? record.slug, count: counts.get(record.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [listed, resolvedApps, locale]);

  const inSource = useMemo(() => listed.filter((shortcut) => sourceFilter === ALL || shortcut.app === sourceFilter), [listed, sourceFilter]);
  const platforms = useMemo(() => [...new Set(inSource.map((shortcut) => shortcut.metadata?.platform).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)), [inSource, locale]);
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inSource.filter((shortcut) => (platformFilter === ALL || shortcut.metadata?.platform === platformFilter) && shortcut.name.toLowerCase().includes(query)).sort(compareShortcuts(sort, locale));
  }, [inSource, platformFilter, search, sort, locale]);
  const hiddenCount = useMemo(() => shortcuts.filter((shortcut) => shortcut.hidden).length, [shortcuts]);
  const lastPlayed = useMemo(() => shortcuts.filter((shortcut) => shortcut.lastLaunchedAt && !shortcut.hidden).sort(compareShortcuts('recent', locale))[0], [shortcuts, locale]);
  const preview = previewId ? visible.find((shortcut) => shortcut.id === previewId) : undefined;
  const featured = preview ?? lastPlayed;
  const featuredApp = resolvedApps.find(({ record }) => record.id === featured?.app);

  const previewGame = (id: string) => {
    setPreviewId(id);
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }
  };

  const showSources = sources.length > 1;
  const platformOptions = platforms.length > 1 && (sourceFilter !== ALL || !showSources) ? [{ value: ALL, label: t('home.library.all') }, ...platforms.map((value) => ({ value, label: value === 'switch2' ? 'Switch 2' : value.charAt(0).toUpperCase() + value.slice(1) }))] : [];
  const tabs: FilterTab[] = [{ value: ALL, label: t('home.library.all'), count: isLoading ? undefined : listed.length }, ...(showSources ? sources : [])];

  const changeSource = (next: string) => {
    setSourceFilter(next);
    setPlatformFilter(ALL);
  };

  const cycleFilter = (step: number) => {
    const options = showSources ? tabs : platformOptions;
    if (options.length === 0) {
      return;
    }

    const current = options.findIndex(({ value }) => value === (showSources ? sourceFilter : platformFilter));
    const { value: next } = options[(current + step + options.length) % options.length];
    if (showSources) {
      changeSource(next);
    } else {
      setPlatformFilter(next);
    }
  };
  useGamepadShortcut('l1', () => cycleFilter(-1));
  useGamepadShortcut('r1', () => cycleFilter(1));
  useGamepadPage({ initialFocusKey: lastPlayed ? RESUME_FOCUS_KEY : visible[0] ? `shortcut-${visible[0].id}` : 'nav-library' });

  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  };

  const selected = visible.filter((shortcut) => selectedIds.has(shortcut.id));

  const setSelectionHidden = async (hidden: boolean) => {
    const ids = selected.filter((shortcut) => shortcut.hidden !== hidden).map((shortcut) => shortcut.id);
    exitSelection();
    await setShortcutsHidden(ids, hidden);
  };

  if (!isLoading && shortcuts.length === 0) {
    return <EmptyLibrary hasApps={apps.length > 0} />;
  }

  return (
    <>
      {isLoading ? <HeroFrame className="animate-pulse bg-card" /> : featured ? <ResumeHero shortcut={featured} app={featuredApp} moddable={moddable?.has(featured.id) ?? false} /> : <PageHeader title={t('nav.library')} />}

      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2">
        <FilterTabs label={t('home.library.sourcesLabel')} tabs={tabs} value={sourceFilter} onChange={changeSource} />
        <div className="ml-auto flex items-center gap-1 max-sm:w-full">
          <SearchField quiet search={search} setSearch={setSearch} placeholder={t('home.library.searchPlaceholder')} />
          <LibraryViewMenu sort={sort} onSortChange={setSort} platforms={platformOptions} platform={platformFilter} onPlatformChange={setPlatformFilter} hiddenCount={hiddenCount} showHidden={showHidden} onShowHiddenChange={setShowHidden} onSelect={() => setSelectionMode(true)} disabled={isLoading} />
        </div>
      </div>

      {selectionMode ? (
        <div className="sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-popover px-3 py-2 shadow-lg">
          <span className="text-sm font-medium">{t('home.library.selectedCount', { count: selected.length })}</span>
          <Button size="sm" variant="ghost" disabled={selected.length === visible.length} onClick={() => setSelectedIds(new Set(visible.map((shortcut) => shortcut.id)))}>
            {t('home.library.selectAll')}
          </Button>
          <div className="ml-auto flex items-center gap-2">
            {selected.some((shortcut) => !shortcut.hidden) ? (
              <Button size="sm" variant="outline" onClick={() => void setSelectionHidden(true)}>
                <EyeOff className="h-4 w-4" /> {t('home.library.hideSelected')}
              </Button>
            ) : null}
            {selected.some((shortcut) => shortcut.hidden) ? (
              <Button size="sm" variant="outline" onClick={() => void setSelectionHidden(false)}>
                <Eye className="h-4 w-4" /> {t('home.library.showSelected')}
              </Button>
            ) : null}
            <Button size="icon" variant="ghost" onClick={exitSelection} aria-label={t('common.cancel')}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <LibraryGridSkeleton />
      ) : listed.length === 0 ? (
        <EmptyState icon={Gamepad2} title={t('home.library.allHidden')}>
          <Button onClick={() => setShowHidden(true)}>{t('home.library.viewHidden')}</Button>
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState icon={SearchX} title={t('home.library.noMatches')} />
      ) : (
        <LibraryGrid shortcuts={visible} resolvedApps={resolvedApps} showAppName={showSources && sourceFilter === ALL} selectionMode={selectionMode} selectedIds={selectedIds} onToggleSelect={toggleSelect} moddable={moddable} previewId={preview?.id} onPreview={previewGame} />
      )}
    </>
  );
}
