import { useTranslation } from 'react-i18next';
import type { SessionStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const DOT_CLASS: Record<SessionStatus, string> = {
  starting: 'bg-amber-400 animate-pulse',
  ready: 'bg-emerald-400',
  stopping: 'bg-slate-400 animate-pulse',
  stopped: 'bg-slate-400',
  failed: 'bg-red-400',
};

export function SessionStatusLabel({ status, className }: { status: SessionStatus; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span className={cn('h-2 w-2 shrink-0 rounded-full', DOT_CLASS[status])} aria-hidden="true" />
      <span className="truncate">{t(`home.status.${status}` as const)}</span>
    </span>
  );
}
