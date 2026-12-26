import { doesFocusableExist, init, pause, resume, setFocus } from '@noriginmedia/norigin-spatial-navigation';
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useHudPrefs } from '@/lib/hud-prefs';
import { type GamepadShortcut, resolveLayoutFor, useConnectedGamepads, useGamepad } from './use-gamepad';

// Public re-exports so all spatial-nav consumers can import from one module.
export { doesFocusableExist, getCurrentFocusKey, navigateByDirection, setFocus, useFocusable } from '@noriginmedia/norigin-spatial-navigation';
export { type GamepadShortcut, useConnectedGamepads } from './use-gamepad';

// Subscribe to a gamepad shoulder/trigger button (L1/R1/L2/R2). The handler
// fires once per press (edge-triggered, no repeat). Suppressed while a Radix
// dialog is open. The handler is read via ref so callers don't need to
// memoize it.
export function useGamepadShortcut(button: GamepadShortcut, handler: () => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    const onEvent = () => handlerRef.current();
    const eventName = `gamepad-${button}`;
    window.addEventListener(eventName, onEvent);
    return () => window.removeEventListener(eventName, onEvent);
  }, [button]);
}

const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter']);

// Keeps the arrows for moving between items: Radix's menu and list triggers open on them.
export function swallowArrowKeys(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
  }
}

const OPEN_OVERLAY = '[role="menu"][data-state="open"], [role="dialog"][data-state="open"], [role="listbox"][data-state="open"]';

// True when the device has no fine pointer (mouse/trackpad/stylus). Matches
// TV-remote setups and basic gamepad-only consoles.
function useNoFinePointer(): boolean {
  const [noFine, setNoFine] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }

    return !window.matchMedia('(any-pointer: fine)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mq = window.matchMedia('(any-pointer: fine)');
    const update = () => setNoFine(!mq.matches);
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  return noFine;
}

// Is the active input device cursorless (TV remote / gamepad)? Sub-components
// use this to decide whether to render gamepad-friendly UI (e.g. on-screen
// keyboard for password entry).
export function useIsCursorless(): boolean {
  const noFine = useNoFinePointer();
  const gamepads = useConnectedGamepads();
  return noFine || gamepads.length > 0;
}

// Page-level hook for spatial navigation. Sets initial focus on the given
// key when the user arrives via gamepad or TV remote (so arrow keys have an
// anchor to move from), and returns whether the active input device is
// cursorless.
//
// Trigger conditions for initial focus:
//   - a gamepad is/becomes connected
//   - the user presses an arrow/Enter and nothing focusable is focused yet
//     (TV remotes never fire `gamepadconnected`, so we need a key-driven
//     fallback to bootstrap navigation)
export function useGamepadPage(opts: { initialFocusKey: string | null }): { isCursorless: boolean } {
  const { initialFocusKey } = opts;
  const isCursorless = useIsCursorless();

  useEffect(() => {
    if (!initialFocusKey) {
      return;
    }

    // A virtualized grid mounts its tiles a few frames after its data arrives.
    let frame = 0;
    const focusFirst = (attemptsLeft: number) => {
      if (doesFocusableExist(initialFocusKey)) {
        setFocus(initialFocusKey);
      } else if (attemptsLeft > 0) {
        frame = requestAnimationFrame(() => focusFirst(attemptsLeft - 1));
      }
    };
    const onGamepadConnected = () => focusFirst(0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (!NAV_KEYS.has(e.key)) {
        return;
      }

      const active = document.activeElement;
      if (active instanceof HTMLElement && active !== document.body && (active.tabIndex >= 0 || active.closest(OPEN_OVERLAY))) {
        return;
      }

      focusFirst(0);
      // Eat this first key so norigin doesn't immediately navigate AWAY from
      // the item we just landed on. Capture phase + stopPropagation ensures
      // norigin's bubble-phase listener on window never sees the event.
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener('gamepadconnected', onGamepadConnected);
    window.addEventListener('keydown', onKeyDown, true);
    if (navigator.getGamepads?.().some((p) => p !== null)) {
      focusFirst(30);
    }

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('gamepadconnected', onGamepadConnected);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [initialFocusKey]);

  return { isCursorless };
}

let initialized = false;

function ensureInit() {
  if (initialized) {
    return;
  }

  init({
    debug: false,
    visualDebug: false,
    throttle: 0,
    shouldFocusDOMNode: true,
  });
  initialized = true;
}

// Pause spatial navigation when either:
//  - a Radix overlay is open (so its own keyboard handling — arrow keys inside
//    menus/dialogs, Escape to close — isn't fought by norigin)
//  - a text-entry element is focused (so the library doesn't preventDefault on
//    Enter and break implicit form submission, or swallow arrows used for
//    caret movement)
function usePauseOnInteraction() {
  useEffect(() => {
    let paused = false;

    const isTextEntry = (el: Element | null) => {
      if (!(el instanceof HTMLElement)) {
        return false;
      }

      if (el.isContentEditable) {
        return true;
      }

      const tag = el.tagName;
      if (tag === 'TEXTAREA') {
        return true;
      }

      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return type !== 'button' && type !== 'submit' && type !== 'reset' && type !== 'checkbox' && type !== 'radio';
      }

      return false;
    };

    const update = () => {
      const shouldPause = document.querySelector(OPEN_OVERLAY) !== null || isTextEntry(document.activeElement);
      if (shouldPause && !paused) {
        pause();
        paused = true;
      } else if (!shouldPause && paused) {
        resume();
        paused = false;
      }
    };
    update();
    // Norigin's window listener cancels its navigation keys even while paused,
    // which breaks arrows in text fields. Enter never goes through it: focused
    // items hold the DOM focus, so the browser already clicks or submits them.
    const shieldNavKeys = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || (paused && NAV_KEYS.has(e.key))) {
        e.stopPropagation();
      }
    };
    document.addEventListener('keydown', shieldNavKeys);
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-state'],
    });
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', shieldNavKeys);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      if (paused) {
        resume();
      }
    };
  }, []);
}

// TV remotes use different keys for "back" depending on vendor: Hisense VIDAA
// usually sends `Backspace`, others send `GoBack` or `BrowserBack`. Translate
// all of them to `Escape` so Radix dialogs close consistently. Skip when a
// text input is focused so backspace can still edit text.
function useBackButtonAlias() {
  useEffect(() => {
    const BACK_KEYS = new Set(['Backspace', 'GoBack', 'BrowserBack']);

    const isTextEntry = (el: Element | null) => {
      if (!(el instanceof HTMLElement)) {
        return false;
      }

      if (el.isContentEditable) {
        return true;
      }

      const tag = el.tagName;
      if (tag === 'TEXTAREA') {
        return true;
      }

      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return type !== 'button' && type !== 'submit' && type !== 'reset' && type !== 'checkbox' && type !== 'radio';
      }

      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!BACK_KEYS.has(e.key) || isTextEntry(document.activeElement)) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      const target = (document.activeElement as HTMLElement) ?? document.body;
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}

export function SpatialNavProvider({ children }: { children: ReactNode }) {
  ensureInit();
  const [prefs] = useHudPrefs();
  const resolveLayout = useCallback((id: string) => resolveLayoutFor(id, prefs.gamepadLayouts), [prefs.gamepadLayouts]);
  useGamepad(resolveLayout);
  usePauseOnInteraction();
  useBackButtonAlias();
  return <>{children}</>;
}
