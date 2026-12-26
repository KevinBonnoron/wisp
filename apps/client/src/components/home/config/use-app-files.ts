import { skipToken, type UseQueryResult, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type AppFileStatus, getAppFiles, saveAppFile } from '@/clients/apps.client';
import type { AppSpec, Volume } from '@/lib/types';
import { useUser } from '@/providers/auth-provider';

export interface AppFiles {
  base?: AppSpec;
  appId?: string;
  volumes: Volume[];
  status: UseQueryResult<{ files: AppFileStatus[] }>;
  changes: ReadonlyMap<string, File | null>;
  stage: (id: string, value: File | null | undefined) => void;
  save: (id: string) => Promise<void>;
  reset: () => void;
}

export function useAppFiles(base: AppSpec | undefined, appId?: string): AppFiles {
  const { t } = useTranslation();
  const user = useUser();
  const volumes = base?.volumes?.filter((volume) => (user.role === 'admin' || volume.scope === 'perUser') && base.files?.some((slot) => slot.volume === volume.id)) ?? [];
  const status = useQuery({
    queryKey: ['app-files', appId, user.id],
    queryFn: appId && volumes.length ? ({ signal }) => getAppFiles(appId, signal) : skipToken,
    gcTime: 0,
  });
  const [changes, setChanges] = useState(() => new Map<string, File | null>());

  function stage(id: string, value: File | null | undefined) {
    setChanges((previous) => {
      const next = new Map(previous);
      if (value === undefined) {
        next.delete(id);
      } else {
        next.set(id, value);
      }
      return next;
    });
  }

  async function save(id: string) {
    const failed: string[] = [];
    for (const [slot, file] of changes) {
      try {
        await saveAppFile(id, slot, file);
      } catch {
        failed.push(slot);
      }
    }
    if (failed.length) {
      if (appId) {
        setChanges(new Map([...changes].filter(([slot]) => failed.includes(slot))));
        await status.refetch();
      }
      const name = failed
        .map(
          (slot) =>
            changes.get(slot)?.name ??
            base?.files
              ?.find((item) => item.id === slot)
              ?.path.split('/')
              .pop(),
        )
        .join(', ');
      throw new Error(t('appConfig.files.saveFailed', { name }));
    }
  }

  return { base, appId, volumes, status, changes, stage, save, reset: () => setChanges(new Map()) };
}
