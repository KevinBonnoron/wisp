import { createFileRoute } from '@tanstack/react-router';
import { SessionsPage } from '@/components/admin/sessions-page';
import { requireAdmin } from '@/lib/route-guards';

export const Route = createFileRoute('/_app/admin/sessions')({
  beforeLoad: requireAdmin,
  component: SessionsPage,
});
