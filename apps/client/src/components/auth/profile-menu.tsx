import { Link } from '@tanstack/react-router';
import { ChevronsUpDown, LogOut, MonitorCog, UserPen } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { displayLabel, UserAvatar } from '@/components/auth/user-avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { swallowArrowKeys, useFocusable } from '@/lib/spatial-nav';
import { cn } from '@/lib/utils';
import { useUser } from '@/providers/auth-provider';
import { HudPreferencesDialog } from './hud-preferences-dialog';

export function ProfileMenu({ side, compact = false }: { side: 'top' | 'bottom'; compact?: boolean }) {
  const { t } = useTranslation();
  const user = useUser();
  const [hudPrefsOpen, setHudPrefsOpen] = useState(false);
  const label = displayLabel(user);
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'profile' });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild onKeyDown={swallowArrowKeys}>
          <button
            ref={ref}
            type="button"
            aria-label={t('auth.profile.openMenu', { name: label })}
            data-focused={focused || undefined}
            className={cn('flex min-w-0 items-center gap-3 border border-solid border-transparent text-left outline-none transition hover:bg-accent/60 focus-visible:border-sky-400 data-[focused]:border-sky-400 data-[state=open]:bg-accent', compact ? 'justify-center rounded-full p-1' : 'rounded-lg p-2')}
          >
            <UserAvatar user={user} className="h-9 w-9 shrink-0 text-sm" />
            {compact ? null : (
              <>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
                <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side={side} align={side === 'top' ? 'start' : 'end'} className="min-w-[13rem]">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span>{label}</span>
            {user.email ? <span className="text-xs font-normal text-muted-foreground">{user.email}</span> : null}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/profile">
              <UserPen /> {t('auth.profile.editProfile')}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setHudPrefsOpen(true)}>
            <MonitorCog /> {t('auth.profile.hudPreferences')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/logout">
              <LogOut /> {t('auth.profile.signOut')}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <HudPreferencesDialog open={hudPrefsOpen} onOpenChange={setHudPrefsOpen} />
    </>
  );
}
