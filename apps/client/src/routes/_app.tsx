import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/shell/app-shell';
import { ServerGuard } from '@/components/shell/server-guard';
import { requireUser } from '@/lib/route-guards';

export const Route = createFileRoute('/_app')({
  beforeLoad: requireUser,
  component: () => (
    <ServerGuard>
      <AppShell />
    </ServerGuard>
  ),
});
