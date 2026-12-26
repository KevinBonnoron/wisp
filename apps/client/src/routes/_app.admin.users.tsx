import { createFileRoute } from '@tanstack/react-router';
import { UsersPage } from '@/components/admin/users-page';
import { requireAdmin } from '@/lib/route-guards';

export const Route = createFileRoute('/_app/admin/users')({
  beforeLoad: requireAdmin,
  component: UsersPage,
});
