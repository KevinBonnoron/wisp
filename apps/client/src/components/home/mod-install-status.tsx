import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ModInstall } from '@/clients/mods.client';
import { Progress } from '@/components/ui/progress';

function formatBytes(bytes: number, locale: string) {
  const unit = bytes >= 1e9 ? 'gigabyte' : bytes >= 1e6 ? 'megabyte' : bytes >= 1e3 ? 'kilobyte' : 'byte';
  const scale = unit === 'gigabyte' ? 1e9 : unit === 'megabyte' ? 1e6 : unit === 'kilobyte' ? 1e3 : 1;
  return new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(bytes / scale);
}

export function ModInstallStatus({ install, game, showTitle = true }: { install: ModInstall; game?: string; showTitle?: boolean }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const downloading = !install.error && install.stage === 'downloading';
  const percent = downloading && install.total > 0 ? Math.min(99, Math.floor((100 * install.downloaded) / install.total)) : null;
  const percentage = percent !== null ? <span className="shrink-0 text-xs font-medium text-primary">{(percent / 100).toLocaleString(locale, { style: 'percent' })}</span> : null;

  return (
    <div className="min-w-0 text-xs font-normal text-muted-foreground tabular-nums">
      {showTitle ? (
        <div className="flex items-center justify-between gap-3 text-sm font-medium text-foreground">
          <span className="truncate" title={install.name}>
            {install.name}
          </span>
          {percentage}
        </div>
      ) : null}
      {game ? (
        <div className="truncate" title={game}>
          {game}
        </div>
      ) : null}
      {install.error ? (
        <div className="mt-1 text-destructive">{t(`home.mods.errors.${install.error}`)}</div>
      ) : install.stage === 'downloading' ? (
        <div className="mt-2 space-y-1.5">
          {percent !== null ? <Progress value={percent} aria-label={t('home.mods.downloading', { name: install.name })} className="h-1.5" /> : null}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {percent === null ? <Loader2 className="size-3 animate-spin" /> : null}
              {showTitle ? null : percentage}
              {formatBytes(install.downloaded, locale)}
              {percent !== null ? ` / ${formatBytes(install.total, locale)}` : null}
            </span>
            <span className="whitespace-nowrap">{formatBytes(install.bytesPerSecond, locale)}/s</span>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex items-center gap-1.5">
          <Loader2 className="size-3 animate-spin" />
          {t(`home.mods.${install.stage}`)}
        </div>
      )}
    </div>
  );
}
