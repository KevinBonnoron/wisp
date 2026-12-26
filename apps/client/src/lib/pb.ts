import PocketBase from 'pocketbase';
import type { UserRecord } from './types';

export const pb = new PocketBase('/');
pb.autoCancellation(false);

export function avatarUrl(user: UserRecord): string | null {
  if (!user.avatar) {
    return null;
  }

  return pb.files.getURL(user, user.avatar);
}
