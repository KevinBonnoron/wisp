import type { ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { swallowArrowKeys, useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';

interface Props<T extends string> {
  focusKey: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export function ToolbarSelect<T extends string>({ focusKey, label, value, options, onChange, icon, disabled, className }: Props<T>) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey });
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled}>
      <SelectTrigger ref={ref} aria-label={label} data-focused={focused || undefined} onKeyDown={swallowArrowKeys} className={cn(TV_FOCUS, className)}>
        {icon}
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
