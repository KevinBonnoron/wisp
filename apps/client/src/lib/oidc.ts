import PocketBase, { BaseAuthStore, ClientResponseError } from 'pocketbase';
import { pb } from '@/lib/pb';

export const OIDC_REDIRECT_URL = `${window.location.origin}/api/oauth2-redirect`;

interface OIDCOptions {
  signal?: AbortSignal;
  link?: boolean;
  profileId?: string;
  register?: boolean;
}

export async function loginWithOIDC(provider: string, { signal, link, profileId, register }: OIDCOptions = {}): Promise<void> {
  signal?.throwIfAborted();
  const previousToken = pb.authStore.token;
  const account = link ? pb.authStore.record : null;
  if (link && (!account || !pb.authStore.isValid)) {
    throw new Error('Sign in before linking an account.');
  }

  // Isolate the popup from session changes and keep SDK request cancellation enabled.
  const client = new PocketBase(pb.baseURL, new BaseAuthStore());
  if (account) {
    client.authStore.save(previousToken, account);
  }

  const popup = window.open('', '_blank', 'popup,width=720,height=800');
  if (!popup) {
    throw new DOMException('Popup blocked', 'NotAllowedError');
  }
  popup.opener = null;
  const cancel = () => client.cancelRequest('oidc');
  signal?.addEventListener('abort', cancel);
  const watch = window.setInterval(() => {
    if (popup.closed) {
      cancel();
    }
  }, 1000);

  try {
    const { token, record } = await client.collection('users').authWithOAuth2({
      provider,
      scopes: ['openid', 'email', 'profile'],
      createData: profileId ? { profileId } : register ? { register: true } : {},
      requestKey: 'oidc',
      urlCallback: (url) => popup.location.replace(url),
      fetch: (url, options) => {
        // The redirect can close the popup before the code exchange finishes.
        window.clearInterval(watch);
        return fetch(url, options);
      },
    });
    if (signal?.aborted || pb.authStore.token !== previousToken) {
      throw new DOMException('Session changed', 'AbortError');
    }
    if ((profileId && record.id !== profileId) || (account && record.id !== account.id)) {
      throw new Error('oidc_profile_mismatch');
    }
    pb.authStore.save(token, record);
  } catch (error) {
    if (error instanceof ClientResponseError && (error.isAbort || error.originalError?.message?.includes('access_denied'))) {
      throw new DOMException('Sign-in cancelled', 'AbortError');
    }
    throw error;
  } finally {
    window.clearInterval(watch);
    signal?.removeEventListener('abort', cancel);
    popup.close();
  }
}
