import { type HttpDelegate, universalClient, withMethods } from 'universal-client';
import { withAuthFetchDelegate } from '@/lib/client';
import type { SessionStatus } from '@/lib/types';

export interface AdminSession {
  id: string;
  status: SessionStatus;
  userId: string;
  userEmail: string;
  userName: string;
  appId: string;
  appSlug: string;
  containerName: string;
  created: string;
  updated: string;
  failureCode: string;
  failureReason: string;
}

export interface StorageInfo {
  dataRoot: string;
  hostDataRoot: string;
  browseRoots: string[];
}

export interface OIDCProvider {
  name: string;
  displayName: string;
  issuer: string;
  clientId: string;
  authURL: string;
  tokenURL: string;
  userInfoURL: string;
  linked: boolean;
  verified: boolean;
}

export interface AuthenticationSettings {
  passwordEnabled: boolean;
  canDisablePassword: boolean;
  providers: OIDCProvider[];
}

export type OIDCInput = Pick<OIDCProvider, 'displayName' | 'issuer' | 'clientId'> & Partial<Pick<OIDCProvider, 'authURL' | 'tokenURL' | 'userInfoURL'>> & { clientSecret: string };

const adminClient = universalClient(
  withAuthFetchDelegate('/api/admin'),
  withMethods(({ delegate }: { delegate: HttpDelegate }) => ({
    getAuthentication: () => delegate.get<AuthenticationSettings>('/authentication'),
    updateAuthentication: (passwordEnabled: boolean) => delegate.put<AuthenticationSettings>('/authentication', { passwordEnabled }),
    saveOIDCProvider: (name: string, input: OIDCInput) => delegate.put<AuthenticationSettings>(`/authentication/${name}`, input),
    deleteOIDCProvider: (name: string) => delegate.delete<AuthenticationSettings>(`/authentication/${name}`),
    getStorage: () => delegate.get<StorageInfo>('/storage'),
    listFolders: (path: string, q: string, page: number, signal: AbortSignal) => delegate.get<{ path: string; folders: string[]; pages: number }>('/storage/folders', { params: { path, q, page }, signal }),
    listSessions: (status?: string) => delegate.get<AdminSession[]>(`/sessions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    stopSession: (id: string) => delegate.post<{ ok: boolean }>(`/sessions/${id}/stop`, {}),
    deleteSession: (id: string) => delegate.delete<{ ok: boolean }>(`/sessions/${id}`),
  })),
);

export const { getAuthentication, updateAuthentication, saveOIDCProvider, deleteOIDCProvider, getStorage, listFolders, listSessions: listAdminSessions, stopSession: adminStopSession, deleteSession: adminDeleteSession } = adminClient;
