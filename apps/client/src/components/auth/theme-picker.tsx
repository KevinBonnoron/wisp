import { useFocusable } from '@/lib/spatial-nav';
import { THEMES } from '@/lib/themes';
import { cn } from '@/lib/utils';

type ThemeChoice = Pick<(typeof THEMES)[number], 'key' | 'name' | 'mode'> & { vars?: Record<string, string> };

// Without its own colors, the classic preview takes those of the dark class.
const CLASSIC: ThemeChoice = { key: '', name: 'Classic Dark', mode: 'dark' };
const CHOICES = [CLASSIC, ...THEMES].sort((a, b) => a.mode.localeCompare(b.mode));

interface Props {
  label: string;
  value: string;
  onChange: (key: string) => void;
}

export function ThemePicker({ label, value, onChange }: Props) {
  return (
    <fieldset aria-label={label} className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {CHOICES.map((choice) => (
        <ThemeTile key={choice.key} choice={choice} active={choice.key === value} onSelect={() => onChange(choice.key)} />
      ))}
    </fieldset>
  );
}

function ThemeTile({ choice, active, onSelect }: { choice: ThemeChoice; active: boolean; onSelect: () => void }) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `theme-${choice.key}` });
  return (
    <button ref={ref} type="button" aria-pressed={active} onClick={onSelect} data-focused={focused || undefined} className="group text-left outline-none">
      <span
        data-slot="card"
        className={cn(
          'block rounded-lg ring-offset-2 ring-offset-background transition group-hover:ring-2 group-hover:ring-border',
          active && 'ring-2 ring-primary group-hover:ring-primary',
          'group-focus-visible:ring-2 group-focus-visible:ring-sky-400 group-data-[focused=true]:ring-2 group-data-[focused=true]:ring-sky-400',
        )}
      >
        <span aria-hidden="true" data-slot="card" className="dark flex h-20 overflow-hidden rounded-lg border border-border bg-background" style={choice.vars}>
          <span className="w-1/4 bg-sidebar px-1.5 py-2.5">
            <span className="block h-1.5 rounded-full bg-primary" />
          </span>
          <span className="flex flex-1 flex-col gap-2 p-2.5">
            <span className="h-1.5 w-1/2 rounded-full bg-foreground" />
            <span className="grid flex-1 grid-cols-3 gap-1.5">
              <span className="rounded border border-border bg-card" />
              <span className="rounded border border-border bg-card" />
              <span className="rounded border border-border bg-card" />
            </span>
          </span>
        </span>
      </span>
      <span className={cn('mt-2 block truncate text-xs', active ? 'font-medium' : 'text-muted-foreground')}>{choice.name}</span>
    </button>
  );
}
