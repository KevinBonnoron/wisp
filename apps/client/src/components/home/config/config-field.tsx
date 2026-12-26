import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';

interface Props {
  id: string;
  label: string;
  hint?: string;
  error?: unknown;
  children: ReactNode;
}

export function ConfigField({ id, label, hint, error, children }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{String(error)}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
