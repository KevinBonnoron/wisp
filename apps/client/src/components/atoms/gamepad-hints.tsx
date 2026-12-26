import { useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useHudPrefs } from '@/lib/hud-prefs';
import { buttonLabels, resolveLayoutFor } from '@/lib/use-gamepad';
import { GamepadHint } from './gamepad-hint';

function useFirstConnectedGamepadId(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const refresh = () => {
      const pad = (navigator.getGamepads?.() ?? []).find((p): p is Gamepad => p !== null);
      setId(pad ? pad.id : null);
    };
    refresh();
    window.addEventListener('gamepadconnected', refresh);
    window.addEventListener('gamepaddisconnected', refresh);
    return () => {
      window.removeEventListener('gamepadconnected', refresh);
      window.removeEventListener('gamepaddisconnected', refresh);
    };
  }, []);
  return id;
}

const SECTIONS: Record<string, boolean> = { '/library': true, '/apps': true, '/admin/sessions': true, '/admin/users': true };

export function GamepadHints() {
  const { t } = useTranslation();
  const [prefs] = useHudPrefs();
  const padId = useFirstConnectedGamepadId();
  const pathname = useLocation({ select: ({ pathname }) => pathname });
  if (!padId || pathname.startsWith('/hud/')) {
    return null;
  }

  const { confirm, cancel, options } = buttonLabels(resolveLayoutFor(padId, prefs.gamepadLayouts));
  return (
    <div className="fixed bottom-4 right-4 z-50 hidden items-center gap-3 rounded-full border bg-popover px-3 py-1.5 text-xs text-muted-foreground shadow-lg md:flex">
      <GamepadHint glyph={confirm} action={t('gamepad.confirm')} />
      <GamepadHint glyph={cancel} action={t('gamepad.back')} />
      {SECTIONS[pathname] ? (
        <>
          <GamepadHint glyph={options} action={t('gamepad.options')} />
          <GamepadHint glyph="L2 R2" action={t('gamepad.sections')} />
        </>
      ) : null}
    </div>
  );
}
