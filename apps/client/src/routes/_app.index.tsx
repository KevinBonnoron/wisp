import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useLibraryShortcuts } from '@/hooks/use-library-shortcuts';

export const Route = createFileRoute('/_app/')({
  component: LandingRedirect,
});

function LandingRedirect() {
  const { data: shortcuts, isReady } = useLibraryShortcuts();
  if (!isReady) {
    return null;
  }

  return <Navigate to={shortcuts.some((shortcut) => !shortcut.hidden) ? '/library' : '/apps'} replace />;
}
