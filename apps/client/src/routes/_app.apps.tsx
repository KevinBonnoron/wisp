import { createFileRoute } from '@tanstack/react-router';
import { AppsPage } from '@/components/home/apps-page';

export const Route = createFileRoute('/_app/apps')({
  component: AppsPage,
});
