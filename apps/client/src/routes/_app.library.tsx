import { createFileRoute } from '@tanstack/react-router';
import { LibraryPage } from '@/components/home/library-page';

export const Route = createFileRoute('/_app/library')({
  component: LibraryPage,
});
