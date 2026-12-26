import { Check, Play, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { useFocusable } from '@/lib/spatial-nav';
import { UI_STYLES, type UIStyle } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  value: UIStyle;
  onChange: (value: UIStyle) => void;
}

export function StylePicker({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <fieldset className="grid min-w-0 gap-4 sm:grid-cols-3">
      <legend className="mb-3 font-semibold">{t('auth.edit.style')}</legend>
      {UI_STYLES.map((style) => (
        <StyleTile key={style} style={style} active={value === style} onSelect={() => onChange(style)} />
      ))}
    </fieldset>
  );
}

function StyleTile({ style, active, onSelect }: { style: UIStyle; active: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `style-${style}` });
  return (
    <div data-ui-style={style} className="relative min-w-0">
      <div aria-hidden="true" inert data-slot="card" className="pointer-events-none flex flex-col gap-2 rounded-xl bg-card p-3 pt-12">
        <div className="relative">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input readOnly className="pl-9 text-sm" placeholder={t('home.library.searchPlaceholder')} />
        </div>
        <div className="flex gap-2">
          <Select value="all">
            <SelectTrigger className="min-w-0 flex-1" />
            <SelectContent>
              <SelectItem value="all">{t('home.library.all')}</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button">
            <Play className="fill-current" /> {t('home.library.play')}
          </Button>
        </div>
      </div>
      <button
        ref={ref}
        type="button"
        data-slot="card"
        aria-pressed={active}
        data-focused={focused || undefined}
        onClick={onSelect}
        className={cn(
          'absolute inset-0 flex cursor-pointer items-start justify-between rounded-xl border p-3 text-sm font-semibold capitalize outline-none ring-offset-2 ring-offset-background transition-colors focus-visible:ring-2 focus-visible:ring-sky-400 data-[focused=true]:ring-2 data-[focused=true]:ring-sky-400',
          active ? 'border-primary ring-1 ring-primary' : 'hover:border-primary/60',
        )}
      >
        {style}
        {active ? <Check className="size-5 text-primary" /> : null}
      </button>
    </div>
  );
}
