import { createFileRoute, redirect } from '@tanstack/react-router';
import { LoginPage } from '@/components/auth/login-page';
import { ServerGuard } from '@/components/shell/server-guard';
import { pb } from '@/lib/pb';

export const Route = createFileRoute('/login')({
  beforeLoad: () => {
    if (pb.authStore.isValid && pb.authStore.record) {
      throw redirect({ to: '/', replace: true });
    }
  },
  component: () => (
    <ServerGuard>
      <LoginPage />
    </ServerGuard>
  ),
});
