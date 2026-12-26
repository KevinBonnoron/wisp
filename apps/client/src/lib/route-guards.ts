import { redirect } from '@tanstack/react-router';
import { pb } from '@/lib/pb';
import type { UserRecord } from '@/lib/types';

export function requireUser() {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    throw redirect({ to: '/login' });
  }
}

export function requireAdmin() {
  requireUser();
  const user = pb.authStore.record as UserRecord;
  if (user.role !== 'admin') {
    throw redirect({ to: '/' });
  }
}
