import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useAuth } from '@/providers/auth-provider';

export const Route = createFileRoute('/logout')({
  component: LogoutPage,
});

function LogoutPage() {
  const navigate = useNavigate();
  const { logout, user } = useAuth();

  useEffect(() => {
    if (user) {
      logout();
    } else {
      void navigate({ to: '/login', replace: true });
    }
  }, [logout, navigate, user]);

  return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Signing out…</div>;
}
