import { type HttpDelegate, universalClient, withMethods } from 'universal-client';
import { withAuthFetchDelegate } from '@/lib/client';
import { pb } from '@/lib/pb';

export interface InstalledMod {
  id: string;
  name: string;
  enabled: boolean;
  // Missing on an imported archive.
  modId?: number;
  fileId?: number;
  url?: string;
  thumbnailUrl?: string;
}

export interface ModInstall {
  id: string;
  modId?: number;
  name: string;
  fileId?: number;
  stage: 'queued' | 'connecting' | 'downloading' | 'installing';
  downloaded: number;
  total: number;
  bytesPerSecond: number;
  error?: 'unusable' | 'source' | 'failed';
}

export interface ModsState {
  searchable: boolean;
  mods: InstalledMod[];
  installs: ModInstall[];
}

export interface ModResult {
  id: number;
  name: string;
  author: string;
  category: string;
  likes: number;
  url: string;
  thumbnailUrl?: string;
  sensitive: boolean;
}

export interface ModSearchPage {
  results: ModResult[];
  hasMore: boolean;
}

export interface ModFile {
  id: number;
  name: string;
  description: string;
  size: number;
}

const modsClient = universalClient(
  withAuthFetchDelegate('/api'),
  withMethods(({ delegate }: { delegate: HttpDelegate }) => ({
    listModdable: (signal?: AbortSignal) => delegate.get<string[]>('/mods/shortcuts', { signal }),
    getMods: (shortcutId: string, signal?: AbortSignal) => delegate.get<ModsState>(`/shortcuts/${shortcutId}/mods`, { signal }),
    searchMods: (shortcutId: string, q: string, page: number, signal?: AbortSignal) => delegate.get<ModSearchPage>(`/shortcuts/${shortcutId}/mod-search`, { params: { q, page }, signal }),
    listModFiles: (shortcutId: string, modId: number) => delegate.get<ModFile[]>(`/shortcuts/${shortcutId}/mod-search/${modId}/files`),
    installMod: (shortcutId: string, modId: number, fileId: number) => delegate.post<ModInstall>(`/shortcuts/${shortcutId}/mods`, { modId, fileId }),
    setModEnabled: (shortcutId: string, id: string, enabled: boolean) => delegate.patch<{ ok: boolean }>(`/shortcuts/${shortcutId}/mods/${encodeURIComponent(id)}`, { enabled }),
    removeMod: (shortcutId: string, id: string) => delegate.delete<{ ok: boolean }>(`/shortcuts/${shortcutId}/mods/${encodeURIComponent(id)}`),
  })),
);

export const { getMods, installMod, listModdable, listModFiles, removeMod, searchMods, setModEnabled } = modsClient;

export class ModImportError extends Error {
  public constructor(public readonly code: 'unusable' | 'failed') {
    super(code);
  }
}

// fetch cannot report how much of a body it has sent.
export function importMod(shortcutId: string, file: File, onProgress: (percent: number) => void): Promise<ModInstall> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api/shortcuts/${shortcutId}/mods/import?name=${encodeURIComponent(file.name)}`);
    request.setRequestHeader('Authorization', pb.authStore.token);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => onProgress(Math.floor((event.loaded / event.total) * 100));
    request.responseType = 'json';
    request.onload = () => (request.status < 300 ? resolve(request.response) : reject(new ModImportError(request.status === 400 ? 'unusable' : 'failed')));
    request.onerror = () => reject(new ModImportError('failed'));
    request.send(file);
  });
}
