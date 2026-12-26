import { useFocusable } from '@/lib/spatial-nav';

interface Props<T extends string> {
  focusKey: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

export function SegmentedRow<T extends string>({ focusKey, label, value, options, onChange }: Props<T>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <span className="text-sm font-medium">{label}</span>
      <fieldset aria-label={label} className="flex rounded-lg bg-card p-1">
        {options.map((option) => (
          <Segment key={option.value} focusKey={`${focusKey}-${option.value}`} label={option.label} active={option.value === value} onSelect={() => onChange(option.value)} />
        ))}
      </fieldset>
    </div>
  );
}

function Segment({ focusKey, label, active, onSelect }: { focusKey: string; label: string; active: boolean; onSelect: () => void }) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey });
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      data-focused={focused || undefined}
      className="h-8 rounded-md px-3.5 text-sm text-muted-foreground outline-none ring-sky-400 transition-colors hover:text-foreground focus-visible:ring-2 aria-pressed:bg-primary aria-pressed:font-medium aria-pressed:text-primary-foreground data-[focused=true]:ring-2"
    >
      {label}
    </button>
  );
}
