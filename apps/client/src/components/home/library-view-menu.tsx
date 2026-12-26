import { CheckSquare, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { swallowArrowKeys, useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';
import type { LibrarySort } from './library-sort';

interface Props {
  sort: LibrarySort;
  onSortChange: (sort: LibrarySort) => void;
  platforms: { value: string; label: string }[];
  platform: string;
  onPlatformChange: (platform: string) => void;
  hiddenCount: number;
  showHidden: boolean;
  onShowHiddenChange: (show: boolean) => void;
  onSelect: () => void;
  disabled: boolean;
}

export function LibraryViewMenu({ sort, onSortChange, platforms, platform, onPlatformChange, hiddenCount, showHidden, onShowHiddenChange, onSelect, disabled }: Props) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'library-view' });
  const activePlatform = platforms.slice(1).find(({ value }) => value === platform);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild onKeyDown={swallowArrowKeys}>
        <Button ref={ref} variant="ghost" disabled={disabled} data-focused={focused || undefined} className={cn('border border-transparent text-muted-foreground data-[state=open]:bg-accent', activePlatform && 'text-foreground', TV_FOCUS)}>
          <SlidersHorizontal />
          {activePlatform?.label ?? t('home.library.view')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-(--radix-dropdown-menu-content-available-height) min-w-52 overflow-y-auto">
        <DropdownMenuLabel className="text-xs text-muted-foreground">{t('home.library.sort')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort} onValueChange={(next) => onSortChange(next as LibrarySort)}>
          <DropdownMenuRadioItem value="name">{t('home.library.sortName')}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="recent">{t('home.library.sortRecent')}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {platforms.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">{t('home.library.platform')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={platform} onValueChange={onPlatformChange}>
              {platforms.map(({ value, label }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        ) : null}
        <DropdownMenuSeparator />
        {hiddenCount > 0 ? (
          <DropdownMenuCheckboxItem checked={showHidden} onCheckedChange={onShowHiddenChange}>
            {t('home.library.hiddenGames', { count: hiddenCount })}
          </DropdownMenuCheckboxItem>
        ) : null}
        <DropdownMenuItem onSelect={onSelect}>
          <CheckSquare /> {t('home.library.select')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
