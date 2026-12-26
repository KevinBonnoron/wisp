import type { PropsWithChildren } from 'react';
import { ProfileMenu } from '@/components/auth/profile-menu';
import { useHasSidebar } from '@/lib/use-media-query';

interface Props extends PropsWithChildren {
  title: string;
}

export function PageHeader({ title, children }: Props) {
  const hasSidebar = useHasSidebar();
  return (
    <header className="mb-5 flex flex-wrap items-center gap-3">
      <h1 className="mr-auto text-2xl font-semibold tracking-tight">{title}</h1>
      {hasSidebar ? null : <ProfileMenu side="bottom" compact />}
      {children}
    </header>
  );
}
