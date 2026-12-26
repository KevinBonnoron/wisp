import { Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PwaInstallBanner } from '@/components/atoms/pwa-install-banner';
import { ProfileMenu } from '@/components/auth/profile-menu';
import { Toaster } from '@/components/ui/sonner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { doesFocusableExist, setFocus, useFocusable, useGamepadShortcut } from '@/lib/spatial-nav';
import { useHasSidebar, useHasWideSidebar } from '@/lib/use-media-query';
import { cn, TV_FOCUS } from '@/lib/utils';
import { LaunchProvider } from '@/providers/launch-provider';
import { ModDownloadsProvider } from '@/providers/mod-downloads';
import { ActiveSessions } from './active-sessions';
import { IdleNotice } from './idle-notice';
import { NavLink, NavSections, useNavItems } from './nav';
import { UpdateNotice } from './update-notice';

const COLLAPSED_KEY = 'wisp:sidebar-collapsed';

export function AppShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const items = useNavItems();
  const hasSidebar = useHasSidebar();
  const canExpand = useHasWideSidebar();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) !== null);
  const rail = collapsed || !canExpand;
  const sidebarVariant = rail ? 'rail' : 'sidebar';

  const toggleCollapsed = () => {
    if (collapsed) {
      localStorage.removeItem(COLLAPSED_KEY);
    } else {
      localStorage.setItem(COLLAPSED_KEY, '1');
    }
    setCollapsed(!collapsed);
  };

  const cycleSection = (step: number) => {
    const index = items.findIndex((item) => pathname.startsWith(item.to));
    void navigate({ to: items[(index + step + items.length) % items.length].to });
  };
  useGamepadShortcut('l2', () => cycleSection(-1));
  useGamepadShortcut('r2', () => cycleSection(1));
  useGamepadShortcut('home', () => {
    if (doesFocusableExist('profile')) {
      setFocus('profile');
      requestAnimationFrame(() => {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.click();
        }
      });
    }
  });

  return (
    <LaunchProvider>
      <IdleNotice />
      <UpdateNotice />
      <Toaster />
      <TooltipProvider>
        <div className="flex min-h-dvh max-md:flex-col">
          {hasSidebar ? (
            <aside className={cn('sticky top-0 flex h-dvh shrink-0 flex-col gap-6 overflow-y-auto border-r bg-sidebar px-3 py-4', rail ? 'w-18' : 'w-60')}>
              <div className={cn('flex h-9 items-center gap-2', rail ? 'justify-center' : 'pl-2')}>
                <img src="/wisp.svg" alt="" className="size-8" />
                {rail ? null : <span className="text-lg font-semibold tracking-tight">Wisp</span>}
              </div>
              <nav aria-label={t('nav.label')} className={cn('flex flex-col', rail ? 'gap-4' : 'gap-6')}>
                <NavSections items={items} variant={sidebarVariant} />
              </nav>
              <div className="mt-auto flex flex-col gap-4">
                <ActiveSessions variant={sidebarVariant} />
                <div className={cn('flex flex-col', rail ? 'gap-3' : 'gap-1')}>
                  {canExpand ? <SidebarToggle collapsed={collapsed} onToggle={toggleCollapsed} /> : null}
                  <ProfileMenu side="top" compact={rail} />
                </div>
              </div>
            </aside>
          ) : null}

          <main className="min-w-0 flex-1 px-4 pb-6 pt-4 md:px-8 md:pb-8 md:pt-6">
            <ModDownloadsProvider>
              <Outlet />
            </ModDownloadsProvider>
          </main>

          {hasSidebar ? null : (
            <div className="sticky bottom-0 z-40">
              <div className="flex flex-col gap-2 px-3 pb-2">
                <PwaInstallBanner />
                <ActiveSessions variant="bar" />
              </div>
              <nav aria-label={t('nav.label')} className="flex gap-1 border-t bg-sidebar px-2 pb-[env(safe-area-inset-bottom)]">
                {items.map((item) => (
                  <NavLink key={item.key} item={item} variant="bar" />
                ))}
              </nav>
            </div>
          )}
        </div>
      </TooltipProvider>
    </LaunchProvider>
  );
}

function SidebarToggle({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'sidebar-toggle' });
  const label = t(collapsed ? 'nav.expand' : 'nav.collapse');
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const button = (
    <button
      ref={ref}
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      data-focused={focused || undefined}
      className={cn('flex h-10 cursor-pointer items-center gap-3 rounded-lg border border-transparent text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent/60 hover:text-foreground', collapsed ? 'justify-center' : 'px-3', TV_FOCUS)}
    >
      <Icon className="size-5 shrink-0" />
      {collapsed ? null : <span className="truncate">{label}</span>}
    </button>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      {collapsed ? <TooltipContent side="right">{label}</TooltipContent> : null}
    </Tooltip>
  );
}
