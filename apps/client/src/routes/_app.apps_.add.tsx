import { createFileRoute } from '@tanstack/react-router';
import { AddAppPage } from '@/components/home/add-app/add-app-page';
import { requireAdmin } from '@/lib/route-guards';

export const Route = createFileRoute('/_app/apps_/add')({
  beforeLoad: requireAdmin,
  component: AddAppPage,
});
