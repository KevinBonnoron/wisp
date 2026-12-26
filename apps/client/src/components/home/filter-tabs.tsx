import { useEffect } from 'react';
import { useFocusable } from '@/lib/spatial-nav';
import { cn } from '@/lib/utils';

export interface FilterTab {
  value: string;
  label: string;
  count?: number;
}

interface Props {
  label: string;
  tabs: FilterTab[];
  value: string;
  onChange: (value: string) => void;
}

export function FilterTabs({ label, tabs, value, onChange }: Props) {
  return (
    <fieldset aria-label={label} className="-ml-2.5 flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] max-sm:basis-full">
      {tabs.map((tab) => (
        <TabButton key={tab.value} tab={tab} active={tab.value === value} onSelect={() => onChange(tab.value)} />
      ))}
    </fieldset>
  );
}

function TabButton({ tab, active, onSelect }: { tab: FilterTab; active: boolean; onSelect: () => void }) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: `filter-tab-${tab.value}` });

  // L1 and R1 can pick a tab that is scrolled out of view.
  useEffect(() => {
    if (active) {
      ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [active, ref]);

  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      data-focused={focused || undefined}
      className={cn(
        'relative h-9 shrink-0 cursor-pointer rounded-md px-2.5 text-sm font-medium text-muted-foreground outline-none ring-inset ring-sky-400 transition-colors hover:text-foreground focus-visible:ring-2 data-[focused=true]:ring-2',
        'after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:rounded-full aria-pressed:text-foreground aria-pressed:after:bg-primary',
      )}
    >
      {tab.label}
      {tab.count === undefined ? null : <span className="ml-1.5 text-xs font-normal text-muted-foreground tabular-nums">{tab.count}</span>}
    </button>
  );
}
