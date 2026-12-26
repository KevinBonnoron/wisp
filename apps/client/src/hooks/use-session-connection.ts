import { useMutation, useQuery } from '@tanstack/react-query';
import { authorizeSession } from '@/clients/sessions.client';
import { type ConnectionPreference, saveConnection, savedConnection } from '@/lib/connection';

interface SelkiesStatus {
  current_mode?: string;
  enable_dual_mode?: boolean;
}

async function fetchConnection(sessionId: string) {
  const response = await fetch(`/s/${sessionId}/api/status`);
  if (!response.ok) {
    throw new Error(response.statusText);
  }

  const { current_mode, enable_dual_mode }: SelkiesStatus = await response.json();
  if (!enable_dual_mode) {
    return null;
  }

  return { webrtc: current_mode === 'webrtc', preference: savedConnection() };
}

// The connection is null when the server has no relay, so there is nothing to choose.
export function useSessionConnection(sessionId: string | undefined) {
  const { data: connection = null } = useQuery({
    queryKey: ['session-connection', sessionId],
    queryFn: () => fetchConnection(sessionId ?? ''),
    enabled: Boolean(sessionId),
    staleTime: Number.POSITIVE_INFINITY,
  });

  const { mutate: changeConnection, isPending } = useMutation({
    mutationFn: (next: ConnectionPreference) => authorizeSession(sessionId ?? '', next),
    onSuccess: (_, next) => {
      saveConnection(next);
      window.parent.location.reload();
    },
  });

  return { connection, changeConnection, isPending };
}
