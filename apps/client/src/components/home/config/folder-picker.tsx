import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight, Folder, FolderOpen, HardDrive, Loader2, Server } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listFolders, type StorageInfo } from '@/clients/admin.client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { moveFocusWithArrows } from '@/lib/arrow-focus';
import { hostPathFor, useStorage } from './use-server-path';

interface Props {
  name: string;
  value: string;
  onChange: (path: string) => void;
  compact?: boolean;
}

export function FolderPicker({ name, value, onChange, compact }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {compact ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <DialogTrigger asChild>
              <Button type="button" className="cursor-pointer" variant="outline" size="icon" aria-label={t('appConfig.folders.browseFor', { name })}>
                <FolderOpen />
              </Button>
            </DialogTrigger>
          </TooltipTrigger>
          <TooltipContent>{t('appConfig.folders.browse')}</TooltipContent>
        </Tooltip>
      ) : (
        <DialogTrigger asChild>
          <Button type="button" className="cursor-pointer" variant="ghost" size="sm" aria-label={t('appConfig.folders.changeFor', { name })}>
            <FolderOpen /> {t('appConfig.folders.change')}
          </Button>
        </DialogTrigger>
      )}
      {open ? (
        <FolderBrowser
          name={name}
          value={value}
          onChange={(path) => {
            onChange(path);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : null}
    </Dialog>
  );
}

function storedPath(path: string, storage: StorageInfo) {
  const clean = path.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
  return clean.startsWith(`${storage.hostDataRoot}/`) ? storage.dataRoot + clean.slice(storage.hostDataRoot.length) : clean;
}

function folderPrefix(path: string) {
  return path === '/' ? '/' : `${path}/`;
}

function folderTrail(root: string, current: string) {
  const trail = [current];
  while (current.length > root.length) {
    current = current.slice(0, current.lastIndexOf('/')) || '/';
    trail.push(current);
  }
  return trail.reverse();
}

function FolderBrowser({ name, value, onChange, onCancel }: Props & { onCancel: () => void }) {
  const { t } = useTranslation();
  const { data: storage, isPending, isError } = useStorage();
  const breadcrumbs = useRef<HTMLElement>(null);
  const [location, setLocation] = useState(value);
  const [typed, setTyped] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const path = storage ? storedPath(location, storage) : '';
  const root = storage?.browseRoots.find((base) => path === base || path.startsWith(folderPrefix(base)));
  const query = useQuery({ queryKey: ['admin', 'folders', path, filter, page], queryFn: ({ signal }) => listFolders(path, filter, page, signal), enabled: !!root, retry: false, gcTime: 0 });
  const pages = query.data?.pages ?? 1;
  const current = query.data?.path ?? path;
  const trail = root ? folderTrail(root, current) : [];
  const displayed = storage && path ? hostPathFor(path, storage) : location;
  const input = typed ?? displayed;
  const valid = input.trim().startsWith('/') && !input.includes(':') && !input.split('/').includes('..');

  useEffect(() => {
    const nav = breadcrumbs.current;
    if (nav && current) {
      nav.scrollLeft = nav.scrollWidth;
    }
  }, [current]);

  useEffect(() => {
    if (search === filter) {
      return;
    }
    const timer = setTimeout(() => {
      setPage(1);
      setFilter(search);
    }, 250);
    return () => clearTimeout(timer);
  }, [search, filter]);

  function visit(next: string) {
    setPage(1);
    setFilter('');
    setSearch('');
    setTyped(null);
    setLocation(next);
    breadcrumbs.current?.focus({ preventScroll: true });
  }

  const entries = root ? query.data?.folders : storage?.browseRoots;
  const Icon = root ? Folder : HardDrive;
  return (
    <DialogContent className="sm:h-[32rem] sm:overflow-hidden" onKeyDown={moveFocusWithArrows}>
      <DialogHeader className="pr-8 text-left">
        <DialogTitle>{t('appConfig.folders.choose')}</DialogTitle>
        <DialogDescription className="truncate">{name}</DialogDescription>
      </DialogHeader>
      <DialogBody className="flex min-h-0 flex-1 flex-col rounded-lg border sm:overflow-hidden max-sm:mr-0 max-sm:overflow-hidden max-sm:pr-0">
        <nav ref={breadcrumbs} tabIndex={-1} className="flex shrink-0 items-center gap-1 overflow-x-auto border-b bg-muted/40 p-1.5 outline-none" aria-label={t('appConfig.folders.host')}>
          <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={() => visit('')}>
            <Server /> {t('appConfig.folders.server')}
          </Button>
          {trail.map((target) => (
            <Fragment key={target}>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              <Button type="button" size="sm" variant="ghost" className="cursor-pointer text-muted-foreground aria-current:text-foreground" aria-current={target === current ? 'location' : undefined} onClick={() => visit(target)}>
                {target.slice(target.lastIndexOf('/') + 1) || '/'}
              </Button>
            </Fragment>
          ))}
        </nav>
        {root && (pages > 1 || page > 1 || filter || search) ? (
          <div className="flex items-center gap-1 border-b p-1.5">
            <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label={t('appConfig.folders.filter')} placeholder={t('appConfig.folders.filter')} className="min-w-0 flex-1" />
            {pages > 1 ? (
              <>
                <Button type="button" size="icon" variant="ghost" aria-label={t('appConfig.folders.prev')} disabled={page === 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft />
                </Button>
                <span className="text-xs tabular-nums">
                  {Math.min(page, pages)} / {pages}
                </span>
                <Button type="button" size="icon" variant="ghost" aria-label={t('appConfig.folders.next')} disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  <ChevronRight />
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        <div key={`${current}:${page}:${filter}`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5" aria-live="polite">
          {isPending || (root && query.isPending) ? (
            <Loader2 className="mx-auto mt-8 size-5 animate-spin text-muted-foreground" />
          ) : isError || query.isError ? (
            <p className="mx-auto max-w-sm px-4 py-8 text-center text-sm text-muted-foreground">{t('appConfig.folders.unavailable')}</p>
          ) : entries?.length ? (
            entries.map((entry) => (
              <button type="button" key={entry} className="flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none" onClick={() => visit(root ? folderPrefix(current) + entry : entry)}>
                <Icon className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 break-all">{root || !storage ? entry : hostPathFor(entry, storage)}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">{t(filter ? 'appConfig.folders.noMatches' : 'appConfig.folders.noSubfolders')}</p>
          )}
        </div>
      </DialogBody>
      <div className="flex flex-col gap-2">
        <Label htmlFor="folder-path">{t('appConfig.folders.host')}</Label>
        {query.data && current !== path && typed === null ? <p className="text-xs text-muted-foreground">{t('appConfig.folders.missing')}</p> : null}
        <div className="flex gap-2">
          <Input
            id="folder-path"
            value={input}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (valid) {
                  visit(input.trim());
                }
              }
            }}
            spellCheck={false}
            autoComplete="off"
            placeholder="/mnt/…"
            className="font-mono text-sm"
          />
          {typed !== null ? (
            <Button type="button" variant="outline" size="icon" disabled={!valid} aria-label={t('appConfig.folders.browse')} onClick={() => visit(input.trim())}>
              <ArrowRight />
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="button" disabled={!valid} onClick={() => onChange(storage ? storedPath(input.trim(), storage) : input.trim())}>
          {t('appConfig.folders.confirm')}
        </Button>
      </div>
    </DialogContent>
  );
}
