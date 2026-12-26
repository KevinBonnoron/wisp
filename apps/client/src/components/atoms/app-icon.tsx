import { useState } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  src: string | null | undefined;
  name: string;
  className?: string;
}

export function AppIcon({ src, name, className }: Props) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return <img src={src} alt="" onError={() => setBroken(true)} className={cn('shrink-0 object-contain', className)} />;
  }

  return <span className={cn('flex shrink-0 items-center justify-center rounded-md bg-muted font-bold text-muted-foreground', className)}>{name.slice(0, 1).toUpperCase()}</span>;
}
