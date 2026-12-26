import { useLiveQuery } from '@tanstack/react-db';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { importMod, installMod, listModdable, listModFiles, type ModInstall, removeMod, searchMods, setModEnabled } from '@/clients/mods.client';
import { appShortcutsCollection, appsCollection } from '@/collections';
import type { AppShortcutRecord } from '@/lib/types';
import { modsQuery, useWatchMods } from '@/providers/mod-downloads';

// The ids of the shortcuts that can have mods. The server decides, from the settings of
// the apps and the games it recognizes: ask again when either changes.
export function useModdable(): Set<string> | undefined {
  const { data: apps = [] } = useLiveQuery((q) => q.from({ a: appsCollection }));
  const { data: shortcuts = [] } = useLiveQuery((q) => q.from({ s: appShortcutsCollection }));
  const version = [...apps, ...shortcuts].reduce((latest, { updated }) => (updated > latest ? updated : latest), '');

  return useQuery({
    queryKey: ['moddable', apps.length, shortcuts.length, version],
    queryFn: ({ signal }) => listModdable(signal),
    placeholderData: keepPreviousData,
    select: (ids) => new Set(ids),
  }).data;
}

export function useMods(shortcut: AppShortcutRecord) {
  const shortcutId = shortcut.id;
  const queryClient = useQueryClient();
  const queryKey = ['mods', shortcutId];
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const watch = useWatchMods();
  const state = useQuery(modsQuery(shortcutId));

  useEffect(() => {
    if (!state.isFetchedAfterMount) {
      return;
    }
    for (const install of state.data?.installs ?? []) {
      if (!install.error) {
        watch(shortcut, install);
      }
    }
  }, [shortcut, state.data, state.isFetchedAfterMount, watch]);
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => setModEnabled(shortcutId, id, enabled),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeMod(shortcutId, id),
    onSettled: refresh,
  });

  return { state, toggle, remove };
}

function useTrackInstall(shortcut: AppShortcutRecord) {
  const queryClient = useQueryClient();
  const watch = useWatchMods();
  return (install: ModInstall) => {
    void queryClient.cancelQueries({ queryKey: ['mods', shortcut.id] });
    watch(shortcut, install);
  };
}

export function useImportMod(shortcut: AppShortcutRecord) {
  const track = useTrackInstall(shortcut);
  const [progress, setProgress] = useState(0);
  const mutation = useMutation({
    mutationFn: (file: File) => {
      setProgress(0);
      return importMod(shortcut.id, file, setProgress);
    },
    onSuccess: track,
  });

  return { ...mutation, progress };
}

export function useModSearch(shortcutId: string, query: string) {
  return useInfiniteQuery({
    queryKey: ['mod-search', shortcutId, query],
    queryFn: ({ pageParam, signal }) => searchMods(shortcutId, query, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
    staleTime: 5 * 60 * 1000,
  });
}

// Installs a mod right away when it has a single usable file, and otherwise returns the
// files to choose from.
export function useInstallMod(shortcut: AppShortcutRecord, modId: number) {
  const shortcutId = shortcut.id;
  const track = useTrackInstall(shortcut);
  return useMutation({
    mutationFn: async (fileId?: number) => {
      if (fileId === undefined) {
        const files = await listModFiles(shortcutId, modId);
        if (files.length !== 1) {
          return files;
        }
        fileId = files[0].id;
      }

      track(await installMod(shortcutId, modId, fileId));
      return null;
    },
  });
}
