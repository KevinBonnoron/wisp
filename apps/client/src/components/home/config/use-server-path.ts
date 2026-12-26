import { useQuery } from '@tanstack/react-query';
import { getStorage, type StorageInfo } from '@/clients/admin.client';
import type { VolumeRow } from './volume-rows';

export function useStorage() {
  return useQuery({ queryKey: ['admin', 'storage'], queryFn: getStorage, staleTime: Number.POSITIVE_INFINITY });
}

export function hostPathFor(path: string, storage: StorageInfo) {
  return path.startsWith(`${storage.dataRoot}/`) ? storage.hostDataRoot + path.slice(storage.dataRoot.length) : path;
}

export function useServerPath() {
  const { data: storage } = useStorage();

  return ({ scope, hostPath }: VolumeRow) => {
    if (!storage || !hostPath) {
      return hostPath;
    }

    if (scope === 'perUser') {
      return `${storage.hostDataRoot}/users/…/${hostPath}`;
    }

    return hostPathFor(hostPath, storage);
  };
}
