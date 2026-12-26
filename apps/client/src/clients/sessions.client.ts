import { type HttpDelegate, universalClient, withMethods } from 'universal-client';
import { withAuthFetchDelegate } from '@/lib/client';
import { automaticConnection, type ConnectionPreference } from '@/lib/connection';
import type { SessionStatus } from '@/lib/types';

interface SessionResponse {
  id: string;
  status: SessionStatus;
  app: string;
}

export type CreateSessionPayload = { appId: string } | { shortcutId: string };

const sessionsClient = universalClient(
  withAuthFetchDelegate('/api/sessions'),
  withMethods(({ delegate }: { delegate: HttpDelegate }) => ({
    createSession: (payload: CreateSessionPayload) => delegate.post<SessionResponse>('', payload),
    authorizeSession: async (id: string, preference?: ConnectionPreference) => {
      const connection = preference === 'auto' ? await automaticConnection() : preference;
      return delegate.post<{ ok: boolean }>(`/${id}/open`, { connection });
    },
    stopSession: (id: string) => delegate.post<{ ok: boolean }>(`/${id}/stop`, {}),
  })),
);

export const { authorizeSession, createSession, stopSession } = sessionsClient;
