import { Link } from '@tanstack/react-router';
import { AppWindow, Gamepad2, type LucideIcon, MonitorPlay, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useFocusable } from '@/lib/spatial-nav';
import { cn } from '@/lib/utils';
import { useUser } from '@/providers/auth-provider';

const NAV_SECTIONS = ['browse', 'admin'] as const;

export interface NavItem {
  key: 'library' | 'apps' | 'sessions' | 'users' | 'authentication';
  to: '/library' | '/apps' | '/admin/sessions' | '/admin/users' | '/admin/authentication';
  icon: LucideIcon;
  section: (typeof NAV_SECTIONS)[number];
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'library', to: '/library', icon: Gamepad2, section: 'browse' },
  { key: 'apps', to: '/apps', icon: AppWindow, section: 'browse' },
  { key: 'users', to: '/admin/users', icon: Users, section: 'admin', adminOnly: true },
  { key: 'sessions', to: '/admin/sessions', icon: MonitorPlay, section: 'admin', adminOnly: true },
  { key: 'authentication', to: '/admin/authentication', icon: ShieldCheck, section: 'admin', adminOnly: true },
];

export function useNavItems(): NavItem[] {
  const isAdmin = useUser().role === 'admin';
  return NAV_ITEMS.filter((item) => isAdmin || !item.adminOnly);
}

export function NavSections({ items, variant }: { items: NavItem[]; variant: 'sidebar' | 'rail' }) {
  const { t } = useTranslation();
  const sections = NAV_SECTIONS.map((key) => ({ key, items: items.filter((item) => item.section === key) })).filter((section) => section.items.length > 0);

  return sections.map((section) => (
    <section key={section.key} aria-label={t(`nav.${section.key}`)} className={cn('flex flex-col gap-1', variant === 'rail' && 'not-first:border-t not-first:pt-4')}>
      {variant === 'sidebar' ? <h2 className="px-3 pb-1 text-xs font-medium text-muted-foreground">{t(`nav.${section.key}`)}</h2> : null}
      {section.items.map((item) => (
        <NavLink key={item.key} item={item} variant={variant} />
      ))}
    </section>
  ));
}

export function NavLink({ item, variant }: { item: NavItem; variant: 'sidebar' | 'rail' | 'bar' }) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLAnchorElement>({ focusKey: `nav-${item.key}` });
  const label = t(`nav.${item.key}` as const);
  const Icon = item.icon;
  const link = (
    <Link
      ref={ref}
      to={item.to}
      aria-label={label}
      data-focused={focused || undefined}
      className={cn(
        'flex items-center rounded-lg border border-solid border-transparent font-medium text-muted-foreground outline-none transition',
        'focus-visible:border-sky-400 data-[focused]:border-sky-400 data-[status=active]:text-foreground',
        variant === 'bar' ? 'min-w-0 flex-1 flex-col justify-center gap-1 py-2 text-[11px]' : 'h-10 gap-3 text-sm hover:bg-accent/60 hover:text-foreground data-[status=active]:bg-accent',
        variant === 'rail' && 'justify-center',
        variant === 'sidebar' && 'px-3',
      )}
    >
      <Icon className="h-5 w-5 shrink-0" />
      {variant === 'rail' ? null : <span className="max-w-full truncate">{label}</span>}
    </Link>
  );

  if (variant !== 'rail') {
    return link;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
