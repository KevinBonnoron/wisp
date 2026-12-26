import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';

export function AddAppCard({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'app-add' });
  return (
    <button
      ref={ref}
      type="button"
      data-slot="card"
      onClick={onClick}
      data-focused={focused || undefined}
      className={cn('flex min-h-40 w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border p-3 text-center text-sm font-medium text-muted-foreground outline-none transition hover:text-foreground', TV_FOCUS, 'border-dashed border-foreground/25 hover:border-foreground/50')}
    >
      <Plus className="h-8 w-8" aria-hidden="true" />
      {t('home.apps.add')}
    </button>
  );
}
