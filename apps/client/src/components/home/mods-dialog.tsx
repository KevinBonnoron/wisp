import { Download, ExternalLink, FileUp, Heart, Loader2, Package, Trash2 } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HttpError } from 'universal-client';
import { type InstalledMod, type ModFile, ModImportError, type ModInstall, type ModResult, type ModsState } from '@/clients/mods.client';
import { ModInstallStatus } from '@/components/home/mod-install-status';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useImportMod, useInstallMod, useModSearch, useMods } from '@/hooks/use-mods';
import { doesFocusableExist, setFocus } from '@/lib/spatial-nav';
import type { AppShortcutRecord } from '@/lib/types';

const SEARCH_DELAY_MS = 350;
// GameBanana refuses shorter searches.
const MIN_SEARCH_LENGTH = 2;

interface Props {
  shortcut: AppShortcutRecord | null;
  onClose: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}

export function ModsDialog({ shortcut, onClose, triggerRef }: Props) {
  // Keeps the content in place while the dialog fades out.
  const [shown, setShown] = useState(shortcut);
  if (shortcut && shortcut !== shown) {
    setShown(shortcut);
  }

  return (
    <Dialog open={shortcut !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        className="sm:max-h-[80vh] sm:max-w-2xl sm:overflow-hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (triggerRef?.current) {
            triggerRef.current.focus();
            return;
          }
          const focusKey = `shortcut-${shown?.id}`;
          if (doesFocusableExist(focusKey)) {
            setFocus(focusKey);
          }
        }}
      >
        {shown ? <ModsPanel key={shown.id} shortcut={shown} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ModsPanel({ shortcut }: { shortcut: AppShortcutRecord }) {
  const { t } = useTranslation();
  const { state, toggle, remove } = useMods(shortcut);
  const count = state.data?.mods.length ?? 0;

  return (
    <>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle className="leading-tight">{t('home.mods.title', { name: shortcut.name })}</DialogTitle>
        <DialogDescription>{t('home.mods.description')}</DialogDescription>
      </DialogHeader>
      <Tabs defaultValue="installed" className="min-h-0 flex-1 gap-4 sm:h-[60vh] sm:flex-initial">
        {state.data?.searchable ? (
          <TabsList className="shrink-0">
            <TabsTrigger value="installed">{count > 0 ? t('home.mods.installedCount', { count }) : t('home.mods.installed')}</TabsTrigger>
            <TabsTrigger value="browse">{t('home.mods.browse')}</TabsTrigger>
          </TabsList>
        ) : null}
        <TabsContent value="installed" className="flex min-h-0 flex-1 flex-col gap-3">
          <ImportButton shortcut={shortcut} />
          <DialogBody className="min-h-0 flex-1 sm:-mr-6 sm:overflow-y-auto sm:pr-6">
            {state.isPending ? (
              <Loading />
            ) : state.isError ? (
              <Notice>{t('home.mods.errors.load')}</Notice>
            ) : (
              <InstalledList state={state.data} onToggle={(id, enabled) => toggle.mutate({ id, enabled })} onRemove={(id) => remove.mutate(id)} busyId={toggle.isPending ? toggle.variables.id : remove.isPending ? remove.variables : null} />
            )}
            {toggle.isError || remove.isError ? <p className="mt-3 text-sm text-destructive">{t('home.mods.errors.change')}</p> : null}
          </DialogBody>
        </TabsContent>
        <TabsContent value="browse" className="flex min-h-0 flex-1 flex-col gap-3">
          <BrowseList shortcut={shortcut} state={state.data} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function ImportButton({ shortcut }: { shortcut: AppShortcutRecord }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const { mutate, isPending, error, progress } = useImportMod(shortcut);

  return (
    <div className="shrink-0">
      <input
        ref={inputRef}
        type="file"
        accept=".zip,.7z,.rar"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            mutate(file);
          }

          // Lets the same file be picked again.
          event.target.value = '';
        }}
      />
      <Button type="button" variant="outline" className="w-full" disabled={isPending} onClick={() => inputRef.current?.click()}>
        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
        {isPending ? t('home.mods.sending', { progress }) : t('home.mods.import')}
      </Button>
      {error ? <p className="mt-2 text-sm text-destructive">{t(`home.mods.errors.${error instanceof ModImportError ? error.code : 'failed'}`)}</p> : null}
    </div>
  );
}

interface InstalledListProps {
  state: ModsState;
  busyId: string | null;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
}

function InstalledList({ state, busyId, onToggle, onRemove }: InstalledListProps) {
  const { t } = useTranslation();
  if (state.mods.length === 0 && state.installs.length === 0) {
    return <Notice>{t(state.searchable ? 'home.mods.empty' : 'home.mods.emptyImportOnly')}</Notice>;
  }

  return (
    <ul className="space-y-2">
      {state.installs.map((install) => (
        <InstallRow key={install.id} install={install} />
      ))}
      {state.mods.map((mod) => (
        <InstalledRow key={mod.id} mod={mod} busy={busyId === mod.id} onToggle={(enabled) => onToggle(mod.id, enabled)} onRemove={() => onRemove(mod.id)} />
      ))}
    </ul>
  );
}

function InstallRow({ install }: { install: ModInstall }) {
  return (
    <li className="rounded-md border bg-card/40 px-3 py-2.5 text-sm">
      <ModInstallStatus install={install} />
    </li>
  );
}

interface InstalledRowProps {
  mod: InstalledMod;
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onRemove: () => void;
}

function InstalledRow({ mod, busy, onToggle, onRemove }: InstalledRowProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="flex items-center gap-3 rounded-md border bg-card/40 p-2 text-sm">
      <Thumbnail src={mod.thumbnailUrl} />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 font-medium">{mod.name}</div>
        {mod.url ? <SourceLink href={mod.url} /> : <span className="text-xs text-muted-foreground">{t('home.mods.imported')}</span>}
      </div>
      {confirming ? (
        <>
          <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onRemove}>
            {t('home.mods.remove')}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            {t('common.cancel')}
          </Button>
        </>
      ) : (
        <>
          <Switch checked={mod.enabled} disabled={busy} onCheckedChange={onToggle} aria-label={t('home.mods.toggleAria', { name: mod.name })} />
          <Button type="button" variant="ghost" size="icon" disabled={busy} className="remove-action" onClick={() => setConfirming(true)} aria-label={t('home.mods.removeAria', { name: mod.name })} title={t('home.mods.remove')}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </>
      )}
    </li>
  );
}

function ModRequestError({ error }: { error: Error }) {
  const { t } = useTranslation();
  if (!(error instanceof HttpError)) {
    return t('home.mods.errors.connection');
  }
  switch (error.status) {
    case 404:
      return t('home.mods.errors.unavailable');
    case 409:
      return t('home.mods.errors.busy');
    case 502:
      return t('home.mods.errors.source');
    default:
      return t('home.mods.errors.request', { status: error.status });
  }
}

function BrowseList({ shortcut, state }: { shortcut: AppShortcutRecord; state: ModsState | undefined }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const trimmed = search.trim();
    const timer = setTimeout(() => setQuery(trimmed.length >= MIN_SEARCH_LENGTH ? trimmed : ''), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isPending, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useModSearch(shortcut.id, query);
  // The most liked list shifts between two pages.
  const results = [...new Map(data?.pages.flatMap((page) => page.results).map((result) => [result.id, result])).values()];

  return (
    <>
      <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('home.mods.searchPlaceholder')} aria-label={t('home.mods.searchPlaceholder')} className="shrink-0" />
      <DialogBody className="min-h-0 flex-1 sm:-mr-6 sm:overflow-y-auto sm:pr-6">
        {isPending ? <Loading /> : null}
        {error ? (
          <Notice>
            <ModRequestError error={error} />
          </Notice>
        ) : null}
        {data && results.length === 0 ? <Notice>{t('home.mods.noMatches')}</Notice> : null}
        <ul className="space-y-2">
          {results.map((result) => (
            <ResultRow key={result.id} shortcut={shortcut} result={result} install={state?.installs.find((install) => install.modId === result.id)} installed={state?.mods.some((mod) => mod.modId === result.id) ?? false} />
          ))}
        </ul>
        {hasNextPage ? (
          <Button type="button" variant="outline" className="mt-3 w-full" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {t('home.mods.more')}
          </Button>
        ) : null}
        <p className="mt-3 text-center text-xs text-muted-foreground">{t('home.mods.credit')}</p>
      </DialogBody>
    </>
  );
}

interface ResultRowProps {
  shortcut: AppShortcutRecord;
  result: ModResult;
  install?: ModInstall;
  installed: boolean;
}

function ResultRow({ shortcut, result, install, installed }: ResultRowProps) {
  const { t } = useTranslation();
  const { mutate, data: files, isPending, error } = useInstallMod(shortcut, result.id);
  const installing = install !== undefined && !install.error;
  const busy = isPending || installing;

  return (
    <li className="rounded-md border bg-card/40 p-2 text-sm">
      <div className="flex items-center gap-3">
        <Thumbnail src={result.thumbnailUrl} />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-medium">{result.name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="truncate">{result.author}</span>
            <span className="inline-flex items-center gap-1">
              <Heart className="h-3 w-3" /> {result.likes}
            </span>
            {result.sensitive ? <span>{t('home.mods.sensitive')}</span> : null}
            <SourceLink href={result.url} />
          </div>
        </div>
        <Button type="button" variant={installed ? 'ghost' : 'outline'} size="sm" disabled={busy} onClick={() => mutate(undefined)}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          <span className="max-sm:sr-only">{installing ? t('home.mods.installing') : installed ? t('home.mods.installAgain') : t('home.install')}</span>
        </Button>
      </div>
      {install ? <ModInstallStatus install={install} showTitle={false} /> : null}
      {error ? (
        <p className="mt-2 text-xs text-destructive">
          <ModRequestError error={error} />
        </p>
      ) : null}
      {files?.length === 0 ? <p className="mt-2 text-xs text-destructive">{t('home.mods.errors.noFiles')}</p> : null}
      {files && files.length > 0 ? <FileChoice files={files} disabled={busy} onPick={mutate} /> : null}
    </li>
  );
}

function FileChoice({ files, disabled, onPick }: { files: ModFile[]; disabled: boolean; onPick: (fileId: number) => void }) {
  const { t, i18n } = useTranslation();
  const size = new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 });
  return (
    <div className="mt-2 border-t pt-2">
      <p className="text-xs text-muted-foreground">{t('home.mods.chooseFile')}</p>
      <ul className="mt-1">
        {files.map((file) => (
          <li key={file.id}>
            <button type="button" disabled={disabled} onClick={() => onPick(file.id)} className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{file.description || file.name}</span>
                {file.description ? <span className="block truncate text-xs text-muted-foreground">{file.name}</span> : null}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{size.format(file.size / 1e6)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thumbnail({ src }: { src?: string }) {
  return <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-muted text-muted-foreground">{src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Package className="h-5 w-5" />}</div>;
}

function SourceLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline">
      <ExternalLink className="h-3 w-3" /> GameBanana
    </a>
  );
}

function Loading() {
  return <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-muted-foreground" />;
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}
