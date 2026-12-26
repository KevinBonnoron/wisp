import { useId } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';

interface Option {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface Props {
  label: string;
  description?: string;
  value: string;
  options: Option[];
  onChange: (next: string) => void;
}

export function SelectRow({ label, description, value, options, onChange }: Props) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 rounded-md px-3 py-2.5">
      <label htmlFor={id} className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        {description ? <div className="mt-0.5 text-xs text-muted-foreground">{description}</div> : null}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-40 shrink-0 sm:w-60" />
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} description={option.description} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
