import { Play } from 'lucide-react';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { AppIcon } from '@/components/atoms/app-icon';
import { Progress } from '@/components/ui/progress';
import type { SessionStatus } from '@/lib/types';
import { cn, TV_FOCUS } from '@/lib/utils';
import { SessionStatusLabel } from './session-status-label';

interface Props extends ComponentProps<'button'> {
  name: string;
  iconUrl: string;
  category?: string;
  sessionStatus?: SessionStatus;
  pullProgress?: number | null;
  isUpdating?: boolean;
  updateProgress?: number | null;
  updateAvailable?: boolean;
}

export function AppTile({ name, iconUrl, category, sessionStatus, pullProgress, isUpdating = false, updateProgress, updateAvailable = false, className, ...rest }: Props) {
  const { t } = useTranslation();
  const isPulling = sessionStatus === 'starting' && typeof pullProgress === 'number' && pullProgress >= 0 && pullProgress < 100;
  const progress = isUpdating ? updateProgress : isPulling ? pullProgress : null;
  const isBusy = isUpdating || sessionStatus === 'starting' || sessionStatus === 'stopping';

  return (
    <button
      type="button"
      data-slot="card"
      className={cn('group flex w-full flex-col overflow-hidden rounded-xl border bg-card text-left text-card-foreground outline-none transition enabled:hover:border-foreground/30 enabled:hover:bg-accent data-[focused=true]:bg-accent disabled:opacity-60', TV_FOCUS, className)}
      {...rest}
    >
      <span className="relative flex aspect-[16/10] w-full items-center justify-center">
        <AppIcon src={iconUrl} name={name} className="h-14 w-14 text-2xl sm:h-20 sm:w-20" />
      </span>
      <span className="flex w-full items-center gap-2 p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-sm font-medium">{name}</span>
          {typeof progress === 'number' ? (
            <span className="flex h-4 items-center gap-2 text-xs tabular-nums text-muted-foreground">
              <Progress value={progress} className="h-1 flex-1" />
              {progress}%
            </span>
          ) : sessionStatus ? (
            <SessionStatusLabel status={sessionStatus} />
          ) : (
            <span className={cn('truncate text-xs text-muted-foreground', (isUpdating || updateAvailable) && 'text-sky-400')}>{isUpdating ? t('home.updating') : updateAvailable ? t('home.updateAvailable') : category ? t(`home.categories.${category}`, { defaultValue: category }) : '\u00a0'} </span>
          )}
        </span>
        {isBusy ? null : (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100 group-data-[focused=true]:opacity-100" aria-hidden="true">
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
          </span>
        )}
      </span>
    </button>
  );
}
