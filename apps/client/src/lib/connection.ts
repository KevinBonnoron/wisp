export type ConnectionPreference = 'auto' | 'home' | 'away';

// Kept per device: the same person plays next to the server and far from it.
const CONNECTION_KEY = 'wisp:connection';

export function savedConnection(): ConnectionPreference {
  const saved = localStorage.getItem(CONNECTION_KEY);
  return saved === 'home' || saved === 'away' ? saved : 'auto';
}

export function saveConnection(connection: ConnectionPreference) {
  if (connection === 'auto') {
    localStorage.removeItem(CONNECTION_KEY);
  } else {
    localStorage.setItem(CONNECTION_KEY, connection);
  }
}

const FAST_PATH_MS = 15;

export async function automaticConnection(): Promise<'home' | 'default'> {
  // The first request can include a TLS handshake.
  try {
    const signal = AbortSignal.timeout(250);
    for (let attempt = 0; attempt < 2; attempt++) {
      const start = performance.now();
      const response = await fetch('/api/health', { cache: 'no-store', signal, redirect: 'error' });
      if (!response.ok) {
        break;
      }
      if (performance.now() - start <= FAST_PATH_MS) {
        return 'home';
      }
    }
  } catch {
    return 'default';
  }
  return 'default';
}
