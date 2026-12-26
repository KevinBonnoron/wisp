import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CatalogEntry } from '@/clients/catalog.client';
import { AppIcon } from '@/components/atoms/app-icon';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { appDescription } from '@/lib/app-spec';
import { moveFocusWithArrows } from '@/lib/arrow-focus';
import { useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';
import { InstallAppForm } from './install-app-form';

export function CatalogCard({ entry }: { entry: CatalogEntry }) {
  const { t, i18n } = useTranslation();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `catalog-${entry.slug}` });
  const [open, setOpen] = useState(false);
  const { name } = entry.spec;
  const description = appDescription(entry.spec, i18n.language);
  const title = t('appConfig.installTitle', { name });

  return (
    <>
      <button
        type="button"
        ref={ref}
        data-slot="card"
        data-focused={focused || undefined}
        aria-label={title}
        onClick={() => setOpen(true)}
        className={cn('group flex min-h-32 cursor-pointer flex-col gap-3 rounded-xl border bg-card p-4 text-left outline-none transition-colors hover:border-primary/50 hover:bg-primary/5', TV_FOCUS)}
      >
        <span className="flex w-full items-center gap-3">
          <AppIcon src={entry.iconUrl} name={name} className="size-10 text-lg" />
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          <Plus className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
        </span>
        <span className="line-clamp-2 text-sm text-muted-foreground">{description}</span>
      </button>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="gap-6" onKeyDown={moveFocusWithArrows} onCloseAutoFocus={() => ref.current?.focus()}>
            <DialogHeader className="flex-row items-center gap-3 pr-8 text-left">
              <AppIcon src={entry.iconUrl} name={name} className="size-12 text-xl" />
              <div className="min-w-0">
                <DialogTitle>{title}</DialogTitle>
                <DialogDescription className="mt-1.5">{description}</DialogDescription>
              </div>
            </DialogHeader>
            <InstallAppForm entry={entry} onClose={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
