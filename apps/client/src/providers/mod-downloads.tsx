import { queryOptions, useQuery } from '@tanstack/react-query';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getMods, type ModInstall } from '@/clients/mods.client';
import { ModInstallStatus } from '@/components/home/mod-install-status';
import type { AppShortcutRecord } from '@/lib/types';

export function modsQuery(shortcutId: string) {
  return queryOptions({ queryKey: ['mods', shortcutId], queryFn: ({ signal }) => getMods(shortcutId, signal) });
}

type Game = Pick<AppShortcutRecord, 'id' | 'name'>;
type Watch = (game: Game, job: ModInstall) => void;
const WatchContext = createContext<Watch | null>(null);

export function useWatchMods() {
  const watch = useContext(WatchContext);
  if (!watch) {
    throw new Error('ModDownloadsProvider is missing');
  }
  return watch;
}

export function ModDownloadsProvider({ children }: PropsWithChildren) {
  const [jobs, setJobs] = useState<{ game: Game; job: ModInstall }[]>([]);
  const watch = useCallback<Watch>((game, job) => setJobs((prev) => (prev.some((entry) => entry.job.id === job.id) ? prev : [...prev, { game, job }])), []);
  const stop = useCallback((id: string) => setJobs((prev) => prev.filter(({ job }) => job.id !== id)), []);
  return (
    <WatchContext.Provider value={watch}>
      {children}
      {jobs.map(({ game, job }, index) => (
        <ModDownload key={job.id} game={game} job={job} poll={index === jobs.findIndex((entry) => entry.game.id === game.id)} stop={stop} />
      ))}
    </WatchContext.Provider>
  );
}

function ModDownload({ game, job, poll, stop }: { game: Game; job: ModInstall; poll: boolean; stop: (id: string) => void }) {
  const { t } = useTranslation();
  const { data, isError, isFetchedAfterMount } = useQuery({ ...modsQuery(game.id), refetchInterval: poll ? 1000 : false });
  const current = data?.installs.find((install) => install.id === job.id);
  const completed = useRef(false);

  useEffect(() => {
    if (!isFetchedAfterMount) {
      return;
    }
    const id = job.id;
    const error = isError ? 'load' : current?.error;
    if (current && !error) {
      toast.loading(<ModInstallStatus install={current} game={game.name} />, { id, icon: null });
      return;
    }
    const options = { id, icon: undefined };
    if (error) {
      toast.error(job.name, { ...options, description: `${game.name} · ${t(`home.mods.errors.${error}`)}` });
    } else {
      const variants = job.fileId ? data?.mods.filter((mod) => mod.fileId === job.fileId).length : 1;
      if (!variants) {
        toast.error(job.name, { ...options, description: `${game.name} · ${t('home.mods.errors.failed')}` });
      } else {
        toast.success(job.name, { ...options, description: `${game.name} · ${t(variants > 1 ? 'home.mods.variantsReady' : 'home.mods.ready')}` });
      }
    }
    completed.current = true;
    stop(id);
  }, [current, data, game, job, isFetchedAfterMount, isError, stop, t]);

  useEffect(() => {
    return () => {
      if (!completed.current) {
        toast.dismiss(job.id);
      }
    };
  }, [job.id]);

  return null;
}
