import { type ComponentProps, useImperativeHandle } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useFocusable } from '@/lib/spatial-nav';
import { cn, TV_FOCUS } from '@/lib/utils';

interface Props extends Omit<ComponentProps<typeof Button>, 'aria-label'> {
  focusKey: string;
  label: string;
}

export function FocusableIconButton({ focusKey, label, ref: outerRef, className, ...props }: Props) {
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey });
  useImperativeHandle(outerRef, () => ref.current);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button {...props} ref={ref} size="icon" aria-label={label} data-focused={focused || undefined} className={cn(TV_FOCUS, className)} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
