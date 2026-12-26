import { CircleAlert, Info } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Toaster as Sonner } from 'sonner';
import { useConnectedGamepads } from '@/lib/spatial-nav';
import { useHasSidebar } from '@/lib/use-media-query';

const COLORS = {
  '--normal-bg': 'var(--popover)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'var(--border)',
  '--border-radius': 'var(--radius)',
  fontFamily: 'inherit',
} as CSSProperties;

export function Toaster() {
  const hasSidebar = useHasSidebar();
  const hasGamepad = useConnectedGamepads().length > 0;
  // Clears the navigation bar on small screens, and the gamepad hints on the others.
  const bottom = hasSidebar ? (hasGamepad ? '4rem' : '1.5rem') : '5rem';

  return (
    <Sonner
      position="bottom-right"
      offset={{ bottom, right: '1.5rem' }}
      mobileOffset={{ bottom }}
      closeButton
      icons={{ error: <CircleAlert className="size-4 text-destructive" />, info: <Info className="size-4 text-muted-foreground" /> }}
      style={COLORS}
      toastOptions={{
        classNames: {
          content: 'min-w-0 flex-1',
          description: 'text-muted-foreground!',
          closeButton: 'static! order-last size-7! shrink-0 transform-none! rounded-md! border-0! bg-transparent! text-muted-foreground! hover:bg-accent! hover:text-foreground! [&_svg]:size-4',
        },
      }}
    />
  );
}
