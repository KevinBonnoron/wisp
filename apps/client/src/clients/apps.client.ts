import { type HttpDelegate, universalClient, withMethods } from 'universal-client';
import { withAuthFetchDelegate } from '@/lib/client';
import { pb } from '@/lib/pb';

export interface AppFileStatus {
  id: string;
  present: boolean;
  managed: boolean;
  available: boolean;
}

export interface AppUpgradePreview {
  from: string;
  to: string;
}

interface AppActionResponse {
  ok: boolean;
}

const appsClient = universalClient(
  withAuthFetchDelegate('/api/apps'),
  withMethods(({ delegate }: { delegate: HttpDelegate }) => ({
    triggerAppUpdate: (appId: string) => delegate.post<AppActionResponse>(`/${appId}/update`, {}),
    getAppFiles: (appId: string, signal: AbortSignal) => delegate.get<{ files: AppFileStatus[] }>(`/${appId}/files`, { signal }),
  })),
);

export const { getAppFiles, triggerAppUpdate } = appsClient;

export function previewAppUpgrade(appId: string, signal: AbortSignal) {
  return pb.send<AppUpgradePreview>(`/api/apps/${appId}/upgrade`, { method: 'GET', signal, cache: 'no-store' });
}

export function upgradeAppConfig(appId: string, plan: AppUpgradePreview) {
  return pb.send<void>(`/api/apps/${appId}/upgrade`, { method: 'POST', body: plan });
}

export async function saveAppFile(appId: string, slotId: string, file: File | null) {
  const headers = new Headers({ Authorization: pb.authStore.token });
  if (file) {
    headers.set('Content-Type', 'application/octet-stream');
    headers.set('X-File-Name', encodeURIComponent(file.name));
  }
  const response = await fetch(`/api/apps/${appId}/files/${encodeURIComponent(slotId)}`, { method: file ? 'PUT' : 'DELETE', headers, body: file });
  if (!response.ok) {
    throw new Error(response.statusText);
  }
}
