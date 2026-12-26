import { createFileRoute } from '@tanstack/react-router';
import { UserPage } from '@/components/admin/user-page';
import { requireAdmin } from '@/lib/route-guards';

export const Route = createFileRoute('/_app/admin/users_/$userId')({
  beforeLoad: requireAdmin,
  component: UserRoute,
});

function UserRoute() {
  return <UserPage userId={Route.useParams().userId} />;
}
