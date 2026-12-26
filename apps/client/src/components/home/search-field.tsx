import { Search } from 'lucide-react';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { doesFocusableExist, navigateByDirection, setFocus, useFocusable, useIsCursorless } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';
import { SearchDialog } from './search-dialog';

interface Props {
  search: string;
  setSearch: (value: string) => void;
  placeholder: string;
  // Without a frame, for a toolbar that already sits on the page.
  quiet?: boolean;
}

const QUIET_CLASS = 'border-transparent bg-transparent shadow-none dark:bg-transparent';

export function SearchField(props: Props) {
  const isCursorless = useIsCursorless();
  return (
    <div className="relative min-w-0 flex-1 basis-40 md:max-w-64">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      {isCursorless ? <SearchButton {...props} /> : <SearchInput {...props} />}
    </div>
  );
}

function SearchInput({ search, setSearch, placeholder, quiet }: Props) {
  const { ref, focused } = useFocusable<HTMLInputElement>({ focusKey: 'search-input' });
  return <Input ref={ref} type="search" aria-label={placeholder} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={placeholder} data-quiet={quiet || undefined} data-focused={focused || undefined} className={cn('pl-9', quiet && QUIET_CLASS, TV_FOCUS)} />;
}

function SearchButton({ search, setSearch, placeholder, quiet }: Props) {
  const [open, setOpen] = useState(false);
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'search-input' });

  // norigin's focus tracking goes stale while paused for the dialog overlay.
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      requestAnimationFrame(() => {
        if (doesFocusableExist('search-input')) {
          setFocus('search-input');
        }
      });
    }
  };

  // After a successful search, dive into the result list so the user sees
  // their match highlighted instead of staying on the search box.
  const handleSubmit = () => {
    requestAnimationFrame(() => {
      if (doesFocusableExist('search-input')) {
        setFocus('search-input');
      }

      requestAnimationFrame(() => navigateByDirection('down'));
    });
  };

  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen(true)} data-focused={focused || undefined} className={cn('flex h-9 w-full items-center rounded-md border border-input bg-transparent pl-9 pr-3 text-left text-sm shadow-xs transition-colors hover:bg-accent/40', quiet && QUIET_CLASS, TV_FOCUS)}>
        <span className={cn('truncate', search ? 'text-foreground' : 'text-muted-foreground')}>{search || placeholder}</span>
      </button>
      <SearchDialog open={open} onOpenChange={handleOpenChange} onSubmit={handleSubmit} search={search} setSearch={setSearch} placeholder={placeholder} />
    </>
  );
}
