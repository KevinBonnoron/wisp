import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts';
import { useParentMessage } from '@/hooks/use-parent-message';
import { useParticipantNotifications } from '@/hooks/use-participant-notifications';
import { useSession } from '@/hooks/use-session';
import { useStatsOverlay } from '@/hooks/use-stats-overlay';
import { useWindowSize } from '@/hooks/use-window-size';
import { isHudEmbedded } from '@/lib/hud-embed';
import { useHudPrefs } from '@/lib/hud-prefs';
import { useSelkiesBridge } from '@/lib/selkies-bridge';
import { useStreamAdvice } from '@/lib/stream-advice';
import { useParticipantRoleHint } from '@/lib/use-participant-role';
import { HudPanel } from './hud-panel';
import { StreamAdviceCard } from './stream-advice-card';

type Mode = 'handle' | 'panel' | 'hidden' | 'advice';

interface HudOverlayProps {
  sessionId: string;
}

const GEOMETRY: Record<Mode, Record<string, string>> = {
  handle: { top: '32px', left: '50%', right: 'auto', bottom: 'auto', transform: 'translateX(-50%)', width: '80px', height: '80px' },
  panel: { top: '0', left: '0', right: 'auto', bottom: 'auto', transform: 'none', width: '100vw', height: '100vh' },
  hidden: { top: '0', left: '0', right: 'auto', bottom: 'auto', transform: 'none', width: '1px', height: '1px' },
  advice: { top: '24px', left: '50%', right: 'auto', bottom: 'auto', transform: 'translateX(-50%)', width: 'min(680px, 100vw)', height: '0' },
};

function sizeHost(mode: Mode, height = GEOMETRY[mode].height) {
  if (!isHudEmbedded()) {
    return;
  }

  // postMessage would let the panel paint once inside the handle's 80px viewport.
  window.parent.dispatchEvent(new CustomEvent('hud:size', { detail: { mode, geometry: { ...GEOMETRY[mode], height } } }));
}

// Bounce focus back to Selkies' parent doc on close so the keyboard shortcut
// keeps working without the user having to refocus the window manually.
function releaseFocusToParent() {
  try {
    (document.activeElement as HTMLElement | null)?.blur();
    window.parent.focus();
  } catch {
    // same-origin → SecurityError shouldn't happen, but defensive.
  }
}

export function HudOverlay({ sessionId }: HudOverlayProps) {
  const { t } = useTranslation();
  const [prefs, updatePrefs] = useHudPrefs();
  const roleHint = useParticipantRoleHint();
  const isGuest = roleHint !== 'owner';
  const restingMode: Mode = isGuest || prefs.hideHandle ? 'hidden' : 'handle';
  const [mode, setMode] = useState<Mode>(() => restingMode);
  const [locked, setLocked] = useState(false);
  const { session, app, isOwner, quit: quitSession, quitPending, goHome, requestFullscreen } = useSession(sessionId);
  const bridge = useSelkiesBridge();
  const windowSize = useWindowSize();
  useParticipantNotifications(sessionId, isOwner);
  useStatsOverlay(bridge.stats, prefs.showStats);
  const { advice, settle, dismiss } = useStreamAdvice(bridge.stats, prefs, windowSize);
  const shownAdvice = isGuest ? null : advice;
  const visibleMode: Mode = locked ? 'hidden' : shownAdvice && mode !== 'panel' ? 'advice' : mode;

  // Push prefs to Selkies whenever they change AND Selkies is ready. Running
  // this at the overlay level means stats keep polling and prefs stay synced
  // even while the panel is collapsed to the handle.
  useEffect(() => {
    if (bridge.ready) {
      bridge.applyPrefs(prefs, windowSize);
    }
  }, [bridge.ready, bridge.applyPrefs, prefs, windowSize]);

  // Feed the parent-rendered capture nudge localized strings — it lives in
  // inject.js (where the stream is) but has no access to i18n.
  useEffect(() => {
    if (!isHudEmbedded()) {
      return;
    }

    window.parent.postMessage(
      {
        type: 'hud:captureStrings',
        strings: {
          releaseHint: t('hud.capture.releaseHint'),
        },
      },
      window.location.origin,
    );
  }, [t]);

  const toggle = useCallback(() => {
    setMode((current) => {
      if (current === 'panel') {
        releaseFocusToParent();
        return restingMode;
      }

      return 'panel';
    });
  }, [restingMode]);

  useParentMessage((ev) => {
    const data = ev.data as { type?: string } | null;
    if (!data) {
      return;
    }

    if (data.type === 'hud:toggle') {
      toggle();
    } else if (data.type === 'hud:open') {
      setMode('panel');
    } else if (data.type === 'hud:quit') {
      quitSession();
    } else if (data.type === 'hud:home') {
      goHome();
    } else if (data.type === 'hud:captured') {
      setLocked(true);
    } else if (data.type === 'hud:released') {
      setLocked(false);
    } else if (data.type === 'hud:resumeStream') {
      if (!bridge.videoActive) {
        bridge.restartVideo();
      }
    }
  });

  useKeyboardShortcuts(
    { meta: true, alt: true },
    {
      o: toggle,
      q: quitSession,
      h: goHome,
      f: requestFullscreen,
    },
  );

  useLayoutEffect(() => {
    sizeHost(visibleMode);
  }, [visibleMode]);

  // As tall as the card, so the app keeps every click around it.
  const adviceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = adviceRef.current;
    if (visibleMode !== 'advice' || !card) {
      return;
    }

    const observer = new ResizeObserver(() => sizeHost('advice', `${card.offsetHeight}px`));
    observer.observe(card);
    return () => observer.disconnect();
  }, [visibleMode]);

  const adviceNeedsMenu = shownAdvice !== null && locked;
  useEffect(() => {
    if (adviceNeedsMenu && isHudEmbedded()) {
      window.parent.postMessage({ type: 'hud:toast', kind: 'warning', message: t('hud.advice.inGame') }, window.location.origin);
    }
  }, [adviceNeedsMenu, t]);

  useEffect(() => {
    if (mode !== 'panel') {
      return;
    }

    function onKeyDown(e: KeyboardEvent) {
      // An open list or dialog closes first, and says so by cancelling the key.
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        setMode(restingMode);
        releaseFocusToParent();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, restingMode]);

  function openPanel() {
    setMode('panel');
  }

  function closePanel() {
    setMode(restingMode);
    releaseFocusToParent();
  }

  const applyAdvice = () => {
    if (shownAdvice) {
      settle();
      void updatePrefs(shownAdvice.setting);
    }
  };

  if (visibleMode === 'hidden') {
    return null;
  }

  if (visibleMode === 'advice' && shownAdvice) {
    return <StreamAdviceCard advice={shownAdvice} onApply={applyAdvice} onDismiss={dismiss} ref={adviceRef} />;
  }

  if (visibleMode === 'handle') {
    return (
      <button
        type="button"
        onClick={openPanel}
        aria-label={t('hud.overlay.openMenu')}
        className="group fixed left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border/70 bg-background/85 shadow-xl backdrop-blur [-webkit-tap-highlight-color:transparent] motion-safe:transition hover:scale-110 hover:bg-background focus-visible:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <img src="/wisp.svg" alt="" className="h-9 w-9 rounded-md" draggable={false} />
      </button>
    );
  }

  return (
    <HudPanel
      app={app}
      session={session}
      sessionId={sessionId}
      isOwner={isOwner}
      bridge={bridge}
      onClose={closePanel}
      onGoHome={goHome}
      onQuit={quitSession}
      onFullscreen={requestFullscreen}
      quitPending={quitPending}
      notice={shownAdvice ? <StreamAdviceCard advice={shownAdvice} onApply={applyAdvice} onDismiss={dismiss} className="mb-4 shrink-0" /> : null}
    />
  );
}
