import type { TFunction } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { LighterSetting, StreamAdvice } from '@/lib/stream-advice';
import { cn } from '@/lib/utils';

interface Props {
  ref?: Ref<HTMLDivElement>;
  advice: StreamAdvice;
  onApply: () => void;
  onDismiss: () => void;
  className?: string;
}

export function StreamAdviceCard({ ref, advice: { cause, setting }, onApply, onDismiss, className }: Props) {
  const { t } = useTranslation();

  return (
    <div ref={ref} role="status" className={cn('flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-popover px-4 py-3 text-popover-foreground', className)}>
      <div className="flex min-w-48 flex-1 items-center gap-3">
        <TriangleAlert className="h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
        <div>
          <p className="text-sm font-medium">{t('hud.advice.title')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t(`hud.advice.causes.${cause}`)}</p>
        </div>
      </div>
      <div className="ml-auto flex shrink-0 gap-2">
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          {t('hud.advice.dismiss')}
        </Button>
        <Button size="sm" onClick={onApply}>
          {settingLabel(t, setting)}
        </Button>
      </div>
    </div>
  );
}

function settingLabel(t: TFunction, setting: LighterSetting): string {
  return 'framerate' in setting ? t('hud.advice.framerate', { framerate: setting.framerate }) : t('hud.advice.resolution', { ...setting.manualResolution });
}
