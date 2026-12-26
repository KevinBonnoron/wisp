import { createFileRoute } from '@tanstack/react-router';
import { AuthenticationPage } from '@/components/admin/authentication-page';
import { requireAdmin } from '@/lib/route-guards';

export const Route = createFileRoute('/_app/admin/authentication')({
  beforeLoad: requireAdmin,
  component: AuthenticationPage,
});
