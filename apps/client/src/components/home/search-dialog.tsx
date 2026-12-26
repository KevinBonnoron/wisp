import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VirtualKeyboard } from '@/components/auth/virtual-keyboard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit?: () => void;
  search: string;
  setSearch: (value: string) => void;
  placeholder: string;
}

export function SearchDialog({ open, onOpenChange, onSubmit, search, setSearch, placeholder }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(search);

  useEffect(() => {
    if (open) {
      setDraft(search);
    }
  }, [open, search]);

  const submit = () => {
    setSearch(draft);
    onOpenChange(false);
    onSubmit?.();
  };

  const cancel = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" showCloseButton={false} onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="items-center text-center">
          <DialogTitle>{t('home.searchKeyboard.title')}</DialogTitle>
          <DialogDescription className="sr-only">{placeholder}</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <div className="flex h-12 w-full items-center rounded-md border border-input bg-transparent pl-9 pr-3 text-base">
            <span className={draft ? 'text-foreground' : 'text-muted-foreground'}>{draft || placeholder}</span>
            <span className="ml-0.5 inline-block h-5 w-[2px] animate-pulse bg-foreground" aria-hidden="true" />
          </div>
        </div>

        <VirtualKeyboard
          onChar={(c) => setDraft((d) => d + c)}
          onBackspace={() => setDraft((d) => d.slice(0, -1))}
          onSubmit={submit}
          onCancel={cancel}
          submitLabel={t('home.searchKeyboard.submit')}
          cancelLabel={t('home.searchKeyboard.cancel')}
          shiftLabel={t('home.searchKeyboard.shift')}
          spaceLabel={t('home.searchKeyboard.space')}
          backspaceLabel={t('home.searchKeyboard.backspace')}
        />
      </DialogContent>
    </Dialog>
  );
}
