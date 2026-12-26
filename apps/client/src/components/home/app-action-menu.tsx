import { EllipsisVertical } from 'lucide-react';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionSheet } from '@/components/ui/action-sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { doesFocusableExist, setFocus, useGamepadShortcut } from '@/lib/spatial-nav';
import { useIsMobile } from '@/lib/use-media-query';

type Surface = 'dropdown' | 'sheet';

interface SurfaceContextValue {
  surface: Surface;
  closeMenu: () => void;
}

const SurfaceContext = createContext<SurfaceContextValue | null>(null);

export function useActionSurface(): SurfaceContextValue {
  const ctx = useContext(SurfaceContext);
  if (!ctx) {
    throw new Error('useActionSurface must be used inside an <AppActionMenu>');
  }

  return ctx;
}

interface Props {
  title: string;
  focusKey: string;
  focused: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  tile: ReactNode;
  children: ReactNode;
}

const TRIGGER_CLASS =
  'absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white outline-none transition hover:bg-black/80 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sky-400 disabled:hidden pointer-fine:opacity-0 group-hover/tile:opacity-100 data-[state=open]:opacity-100';

// The tile runs its main action; this menu holds the others, behind the "…"
// button, a right click, or the gamepad's options button.
export function AppActionMenu({ title, focusKey, focused, open, onOpenChange, disabled = false, tile, children }: Props) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const surface: Surface = isMobile ? 'sheet' : 'dropdown';
  const ctx = useMemo<SurfaceContextValue>(() => ({ surface, closeMenu: () => onOpenChange(false) }), [surface, onOpenChange]);
  const label = t('home.moreActions', { name: title });

  useGamepadShortcut('options', () => {
    if (focused && !disabled) {
      onOpenChange(true);
    }
  });

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: right click only duplicates the "…" button
    <div
      className="group/tile relative"
      onContextMenu={(event) => {
        event.preventDefault();
        if (!disabled) {
          onOpenChange(true);
        }
      }}
    >
      {tile}
      <SurfaceContext.Provider value={ctx}>
        {isMobile ? (
          <>
            <button type="button" aria-label={label} disabled={disabled} onClick={() => onOpenChange(true)} className={TRIGGER_CLASS}>
              <EllipsisVertical className="h-4 w-4" />
            </button>
            <ActionSheet open={open} onOpenChange={onOpenChange} title={title}>
              {children}
            </ActionSheet>
          </>
        ) : (
          <DropdownMenu open={open} onOpenChange={onOpenChange}>
            <DropdownMenuTrigger aria-label={label} disabled={disabled} className={TRIGGER_CLASS}>
              <EllipsisVertical className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="min-w-[11rem]"
              // Linux opens the menu on right button down: its release over an item would select it.
              onPointerUpCapture={(event) => {
                if (event.button !== 0) {
                  event.stopPropagation();
                }
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                if (doesFocusableExist(focusKey)) {
                  setFocus(focusKey);
                }
              }}
            >
              <DropdownMenuLabel className="text-xs text-muted-foreground">{title}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {children}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </SurfaceContext.Provider>
    </div>
  );
}
