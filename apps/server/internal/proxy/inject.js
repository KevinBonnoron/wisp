// @ts-check
// Injected into every Selkies-proxied HTML page. Mounts the HUD iframe,
// relays messages, remaps keyboard/gamepad input, and bounces back to / when
// the underlying WebSocket dies.
//
// Bump this whenever you change the file so it's easy to confirm in DevTools
// that the latest version is actually being served (no browser cache hit).
const __WISP_INJECT_VERSION__ = '2026-12-29-4';
console.log('[wisp] inject.js loaded, version:', __WISP_INJECT_VERSION__);

/** @typedef {Navigator & { keyboard?: { lock?: () => void, unlock?: () => void, getLayoutMap?: () => Promise<Map<string, string>> } }} NavWithKeyboard */
/** @typedef {Window & typeof globalThis & { __wispHudMounted?: boolean, __wisp?: { role?: string, slot?: number, hash?: string }, webrtcInput?: any, selkiesTransport?: EventTarget, __SELKIES_STREAMING_MODE__?: string, stream_stats?: { latest?: object | null }, fps?: number }} WispWindow */
/** @typedef {KeyboardEvent & { __wispRemap?: boolean }} WispKeyboardEvent */
/** @typedef {'success' | 'error' | 'info' | 'warning'} ToastKind */
/** @typedef {'nintendo' | 'sony' | 'xbox'} PadLayout */

(() => {
  const w = /** @type {WispWindow} */ (window);
  if (w.__wispHudMounted) {
    return;
  }
  w.__wispHudMounted = true;

  const sessionMatch = window.location.pathname.match(/^\/s\/([^/]+)\//);
  if (!sessionMatch) {
    return;
  }
  const sessionId = sessionMatch[1];

  // Covers Selkies' own connection messages and the empty desktop until the app
  // draws something. Gives up after a while so a real problem stays visible and
  // the HUD, stacked below, becomes reachable.
  function showLoadingScreen() {
    const style = document.createElement('style');
    style.textContent = '@keyframes wisp-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){#wisp-loading i{animation-duration:4s!important}}';
    const screen = document.createElement('div');
    screen.id = 'wisp-loading';
    screen.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#0b0b0d;transition:opacity .3s ease;';
    screen.innerHTML = '<i style="position:absolute;width:96px;height:96px;border-radius:50%;border:3px solid rgba(255,255,255,.12);border-top-color:#fff;animation:wisp-spin 1s linear infinite"></i><img src="/wisp.svg" alt="" width="44" height="44">';
    document.documentElement.append(style, screen);

    const probe = document.createElement('canvas');
    probe.width = 32;
    probe.height = 18;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    const deadline = performance.now() + 30_000;

    const appIsDrawing = () => {
      for (const el of document.querySelectorAll('canvas,video')) {
        const source = /** @type {HTMLCanvasElement | HTMLVideoElement} */ (el);
        if (!ctx || source.clientWidth < window.innerWidth / 2) {
          continue;
        }
        ctx.clearRect(0, 0, probe.width, probe.height);
        try {
          ctx.drawImage(source, 0, 0, probe.width, probe.height);
        } catch {
          continue;
        }
        const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 0 && Math.max(data[i], data[i + 1], data[i + 2]) > 24) {
            return true;
          }
        }
      }
      return false;
    };

    const timer = setInterval(() => {
      if (!document.querySelector('#stream ~ #playButton:not(.hidden)') && !appIsDrawing() && performance.now() < deadline) {
        return;
      }
      clearInterval(timer);
      screen.style.opacity = '0';
      setTimeout(() => {
        screen.remove();
        style.remove();
      }, 300);
    }, 250);
  }
  showLoadingScreen();

  // Firefox's VA-API decoder keeps returning the same few pictures: the video freezes while the
  // session goes on. Selkies reads this tab preference when it loads, right after this script.
  function preferSoftwareDecodingOnLinuxFirefox() {
    if (!/Linux(?!.*Android).*Firefox\//.test(navigator.userAgent)) {
      return;
    }

    const page = (window.location.origin + window.location.pathname).replace(/[^a-zA-Z0-9._-]/g, '_');
    try {
      sessionStorage.setItem(`${page}_prefer_software_decode`, `${new Date().toISOString()} Firefox on Linux repeats old frames in hardware`);
    } catch {}
  }
  preferSoftwareDecodingOnLinuxFirefox();

  const nav = /** @type {NavWithKeyboard} */ (navigator);

  const RELAY = ['serverSettings', 'sidebarButtonStatusUpdate', 'pipelineStatusUpdate', 'stats', 'clientRoleUpdate', 'fileUpload'];

  /** @type {Record<ToastKind, string>} */
  const TOAST_BG = {
    success: 'rgba(30,80,60,.92)',
    error: 'rgba(120,30,30,.92)',
    info: 'rgba(30,60,100,.92)',
    warning: 'rgba(120,90,30,.92)',
  };

  // Layout switch: remap event.key (the character Selkies uses for keysyms) so the
  // VM receives keysyms matching the physical key position in the target layout.
  // kbLayout='qwerty' with AZERTY host: AZERTY char → QWERTY char at same position.
  // kbLayout='azerty' with QWERTY host: QWERTY char → AZERTY char at same position.
  /** @type {Record<string, string>} */
  const QWERTY_KEY_REMAP = { a: 'q', q: 'a', z: 'w', w: 'z', m: ';', ',': 'm' };
  /** @type {Record<string, string>} */
  const AZERTY_KEY_REMAP = { q: 'a', a: 'q', w: 'z', z: 'w', ';': 'm', m: ',' };

  // AZERTY number row: unshifted characters are &, é, ", etc.
  // Selkies uses event.key to build keysyms, so XK_ampersand → X server places
  // it at the Shift+7 keycode (wrong for gaming). Fix: remap event.key to the
  // QWERTY-equivalent digit so Selkies sends XK_1..XK_0, which X maps to the
  // correct Digit1..Digit0 physical keycode.
  // Key: event.code → { azerty: unshifted char on AZERTY, qwerty: target key }
  /** @type {Record<string, {azerty: string, qwerty: string}>} */
  const AZERTY_NUMROW = {
    Digit1: { azerty: '&', qwerty: '1' },
    Digit2: { azerty: 'é', qwerty: '2' },
    Digit3: { azerty: '"', qwerty: '3' },
    Digit4: { azerty: "'", qwerty: '4' },
    Digit5: { azerty: '(', qwerty: '5' },
    Digit6: { azerty: '-', qwerty: '6' },
    Digit7: { azerty: 'è', qwerty: '7' },
    Digit8: { azerty: '_', qwerty: '8' },
    Digit9: { azerty: 'ç', qwerty: '9' },
    Digit0: { azerty: 'à', qwerty: '0' },
    Minus: { azerty: ')', qwerty: '-' },
    Equal: { azerty: '=', qwerty: '=' },
  };

  /**
   * On AZERTY keyboards, number-row keys produce characters (&, é, "…) that
   * Selkies maps to keysyms at the wrong X keycode positions.  Re-dispatch with
   * the QWERTY-equivalent key value so Selkies sends XK_1…XK_0 instead.
   * @param {WispKeyboardEvent} event
   */
  function onAzertyNumrowFix(event) {
    if (!hostIsAzerty || event.__wispRemap) {
      return;
    }
    const entry = AZERTY_NUMROW[event.code];
    if (!entry || event.key !== entry.azerty) {
      return;
    }
    const { type, code, location, repeat, isComposing, ctrlKey, shiftKey, altKey, metaKey, target } = event;
    event.preventDefault();
    event.stopImmediatePropagation();
    const synth = new KeyboardEvent(type, {
      key: entry.qwerty,
      code,
      location,
      repeat,
      isComposing,
      ctrlKey,
      shiftKey,
      altKey,
      metaKey,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    Object.defineProperty(synth, '__wispRemap', { value: true });
    (target || window).dispatchEvent(synth);
  }

  let kbLayout = 'auto';
  /** @type {Record<string, PadLayout>} */
  let padOverrides = {};
  let hostIsAzerty = false;
  /** @type {HTMLElement | null} */
  let toastHost = null;
  /** @type {HTMLElement | null} */
  let statsHost = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let disconnectTimer = null;
  let navigated = false;
  let hudPanelOpen = false;
  let blurAt = 0;

  // The pointer is locked to the stream only while the app hides its own cursor, as games do to
  // look around: menus and desktop apps keep the browser's cursor. The canvas lives in this parent
  // doc, so the lock is requested here. Owner-only: viewers and gamepad players don't forward
  // mouse input, so trapping their cursor is pointless.
  const wispRole = w.__wisp?.role || '';
  const captureEligible = wispRole === '' && navigator.maxTouchPoints === 0;
  let appHidesCursor = false;
  let freedByUser = false;
  let pointerLocked = false;
  let recaptureOnMenuClose = false;
  let wheelAsleep = true;
  let lastNotchAt = 0;
  /** @type {{ releaseHint: string }} */
  let captureStrings = {
    releaseHint: 'Win+Alt+W to free the cursor',
  };
  /** @type {HTMLElement | null} */
  let captureHint = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let captureHintTimer = null;

  // Shortcuts dispatch on `e.key` (the labelled letter) rather than `e.code`
  // (the QWERTY-position name), so AZERTY/QWERTY both work without remapping.
  const SHORTCUT_KEYS = new Set(['o', 'w', 'q', 'h', 'f']);

  const iframe = document.createElement('iframe');
  iframe.src = `/hud/${sessionId}`;
  iframe.style.cssText = 'position:fixed;top:32px;left:50%;transform:translateX(-50%);width:80px;height:80px;border:0;background:transparent;opacity:0;z-index:2147483645;color-scheme:normal;';

  function mountHud() {
    (document.body || document.documentElement).appendChild(iframe);
  }

  /**
   * @param {'handle' | 'panel' | 'hidden' | 'advice'} mode
   * @param {{ top?: string, left?: string, right?: string, bottom?: string, transform?: string, width?: string, height?: string }} [g]
   */
  function applyIframeGeometry(mode, g) {
    const closingPanel = hudPanelOpen && mode !== 'panel';
    iframe.style.pointerEvents = mode === 'hidden' ? 'none' : 'auto';
    iframe.style.opacity = mode === 'hidden' ? '0' : '1';
    hudPanelOpen = mode === 'panel';

    // If the menu was opened mid-game (we released the pointer for it), re-lock
    // on close so the player resumes without an extra click. The close gesture
    // (click/key in the HUD iframe) propagates user activation to this parent
    // document, so requestPointerLock is allowed here.
    if (closingPanel && recaptureOnMenuClose) {
      recaptureOnMenuClose = false;
      requestCapture();
    }

    if (!g || typeof g !== 'object') {
      return;
    }
    if (g.top !== undefined) {
      iframe.style.top = g.top;
    }
    if (g.left !== undefined) {
      iframe.style.left = g.left;
    }
    if (g.right !== undefined) {
      iframe.style.right = g.right;
    }
    if (g.bottom !== undefined) {
      iframe.style.bottom = g.bottom;
    }
    if (g.transform !== undefined) {
      iframe.style.transform = g.transform;
    }
    if (g.width !== undefined) {
      iframe.style.width = g.width;
    }
    if (g.height !== undefined) {
      iframe.style.height = g.height;
    }
  }

  /** @param {'hud:toggle' | 'hud:quit' | 'hud:home' | 'hud:open' | 'hud:captured' | 'hud:released' | 'hud:resumeStream'} type */
  function postToHud(type) {
    iframe.contentWindow?.postMessage({ type }, window.location.origin);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  }

  /**
   * @param {string} message
   * @param {ToastKind} [kind] - Unknown kinds fall back to 'info'.
   */
  function showToast(message, kind) {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483646;display:flex;flex-direction:column;gap:8px;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;';
      (document.body || document.documentElement).appendChild(toastHost);
    }

    const toast = document.createElement('div');
    const bg = (kind && TOAST_BG[kind]) || TOAST_BG.info;
    toast.style.cssText = `background:${bg};color:#fff;padding:10px 14px;border-radius:8px;font-size:13px;font-weight:500;box-shadow:0 8px 24px rgba(0,0,0,.35);backdrop-filter:blur(8px);transform:translateX(120%);transition:transform .25s ease,opacity .25s ease;opacity:0;max-width:320px;`;
    toast.textContent = String(message || '');
    toastHost.appendChild(toast);
    requestAnimationFrame(() => {
      toast.style.transform = 'translateX(0)';
      toast.style.opacity = '1';
    });

    setTimeout(() => {
      toast.style.transform = 'translateX(120%)';
      toast.style.opacity = '0';
      setTimeout(() => {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 300);
    }, 4000);
  }

  /** @param {string[]} items - Empty hides the figures. */
  function showStats(items) {
    if (!statsHost) {
      statsHost = document.createElement('div');
      statsHost.id = 'wisp-stats';
      statsHost.style.cssText =
        'position:fixed;top:12px;left:12px;z-index:2147483644;display:none;flex-wrap:wrap;gap:2px 12px;max-width:calc(100vw - 24px);padding:5px 10px;border-radius:8px;background:rgba(15,15,18,.72);color:#fff;font:500 12px system-ui,-apple-system,sans-serif;font-variant-numeric:tabular-nums;pointer-events:none;';
      (document.body || document.documentElement).appendChild(statsHost);
    }

    statsHost.style.display = items.length > 0 ? 'flex' : 'none';
    statsHost.replaceChildren(
      ...items.map((item) => {
        const figure = document.createElement('span');
        figure.textContent = String(item);
        return figure;
      }),
    );
  }

  // Selkies reads the clipboard on the focus event, which doesn't carry user
  // activation in Chrome -> NotAllowedError. We prime the permission on the
  // first user gesture so Chrome grants it for the session. The other browsers
  // have no such permission: a read opens a Paste button that holds the mouse.
  async function primeClipboard() {
    try {
      await navigator.permissions.query({ name: /** @type {PermissionName} */ ('clipboard-read') });
      await navigator.clipboard.readText();
    } catch {}
  }

  // Selkies' #keyboard-input-assist is the trampoline that traps focus so keys
  // get captured. On desktop we don't need its text-input pathway (keys are
  // relayed via keydown/keyup at the document level), so we mark it readonly +
  // refuse focus globally. Readonly alone doesn't suppress Firefox's "Paste"
  // tooltip on type="search", hence the focusin trap. IME users on desktop
  // lose composition through that input as a tradeoff.
  function neutralizeSelkiesInputOnDesktop() {
    if (navigator.maxTouchPoints > 0) {
      return;
    }

    /** @param {EventTarget | Element | null | undefined} el @returns {el is HTMLInputElement} */
    const isAssistInput = (el) => el instanceof HTMLInputElement && el.id === 'keyboard-input-assist';

    /** @param {Element | null | undefined} el */
    const markReadOnly = (el) => {
      if (isAssistInput(el)) {
        el.readOnly = true;
        if (document.activeElement === el) {
          el.blur();
        }
      }
    };

    markReadOnly(document.querySelector('#keyboard-input-assist'));

    new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          if (!(n instanceof HTMLElement)) {
            continue;
          }
          if (n.matches('#keyboard-input-assist')) {
            markReadOnly(n);
          }
          markReadOnly(n.querySelector('#keyboard-input-assist'));
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });

    // Global focusin trap: catches both initial focus (before our per-element
    // listener could attach) and any re-focus attempt.
    document.addEventListener(
      'focusin',
      (e) => {
        if (isAssistInput(e.target)) {
          e.target.blur();
        }
      },
      { capture: true },
    );
  }

  // Browser/OS shortcuts (Alt+Tab, Cmd+Tab, F11, Ctrl+T, etc.) consume the
  // modifier keyup before Selkies sees it, leaving the VM convinced the key
  // is still pressed → Alt+click in Steam multi-selects, etc. Dispatch
  // synthetic keyups across multiple targets so we hit whichever node Selkies
  // listens on. Caveat: if Selkies filters `event.isTrusted`, this is a no-op.
  function releaseStuckModifiers() {
    /** @type {Array<[string, string]>} */
    const modifiers = [
      ['MetaLeft', 'Meta'],
      ['MetaRight', 'Meta'],
      ['AltLeft', 'Alt'],
      ['AltRight', 'Alt'],
      ['ControlLeft', 'Control'],
      ['ControlRight', 'Control'],
      ['ShiftLeft', 'Shift'],
      ['ShiftRight', 'Shift'],
    ];
    /** @type {Array<EventTarget>} */
    const targets = [window, document, document.documentElement, document.body].filter(Boolean);
    if (document.activeElement instanceof HTMLElement && !targets.includes(document.activeElement)) {
      targets.push(document.activeElement);
    }
    for (const [code, key] of modifiers) {
      for (const t of targets) {
        t.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true, cancelable: true, composed: true }));
      }
    }
  }

  function resumeMedia() {
    const els = document.querySelectorAll('audio,video');
    for (let i = 0; i < els.length; i++) {
      const el = /** @type {HTMLMediaElement} */ (els[i]);
      if (el.paused) {
        el.play().catch(() => {});
      }
    }
  }

  /**
   * @param {string} k - Anything other than 'qwerty'/'azerty' falls back to 'auto' (no remap).
   * @param {Record<string, PadLayout>} [layouts] - Map of gamepad.id → layout override.
   */
  function setInputRemap(k, layouts) {
    kbLayout = k === 'qwerty' || k === 'azerty' ? k : 'auto';
    padOverrides = layouts && typeof layouts === 'object' ? layouts : {};
    console.log('[wisp] setInputRemap kbLayout=', kbLayout, 'hostIsAzerty=', hostIsAzerty, 'needsRemap=', needsKbRemap());
  }

  function needsKbRemap() {
    if (kbLayout === 'auto') {
      return false;
    }

    if (kbLayout === 'qwerty' && hostIsAzerty) {
      return true;
    }

    if (kbLayout === 'azerty' && !hostIsAzerty) {
      return true;
    }

    return false;
  }

  /**
   * Remap event.key so Selkies sends the keysym for the correct physical
   * position in the target layout.  Selkies uses event.key (not event.code)
   * for its keysym lookup, so changing key is what actually reaches the X server.
   * @param {WispKeyboardEvent} event
   */
  function onKeyboardRemap(event) {
    if (!needsKbRemap() || event.__wispRemap) {
      return;
    }
    const label = event.key.toLowerCase();
    const table = kbLayout === 'qwerty' ? QWERTY_KEY_REMAP : AZERTY_KEY_REMAP;
    const targetKey = table[label];
    if (!targetKey) {
      return;
    }
    console.log('[wisp] onKeyboardRemap', event.key, '->', targetKey);
    const { type, code, location, repeat, isComposing, ctrlKey, shiftKey, altKey, metaKey, target } = event;
    event.preventDefault();
    event.stopImmediatePropagation();
    const synth = new KeyboardEvent(type, {
      key: targetKey,
      code,
      location,
      repeat,
      isComposing,
      ctrlKey,
      shiftKey,
      altKey,
      metaKey,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    Object.defineProperty(synth, '__wispRemap', { value: true });
    (target || window).dispatchEvent(synth);
  }

  function discoverHostLayout() {
    if (!nav.keyboard?.getLayoutMap) {
      return;
    }

    nav.keyboard
      .getLayoutMap()
      .then((layout) => {
        hostIsAzerty = (layout.get('KeyA') || '').toLowerCase() === 'q';
        console.log('[wisp] discoverHostLayout KeyA=', layout.get('KeyA'), 'hostIsAzerty=', hostIsAzerty);
      })
      .catch(() => {});
  }

  /**
   * @param {string} id - The gamepad's `Gamepad.id` string.
   * @returns {PadLayout}
   */
  function detectPadLayout(id) {
    if (/vendor:\s*057e/i.test(id)) {
      return 'nintendo';
    }
    if (/vendor:\s*054c/i.test(id)) {
      return 'sony';
    }
    if (/vendor:\s*045e/i.test(id)) {
      return 'xbox';
    }

    const lower = (id || '').toLowerCase();
    if (/switch|joy.?con|pro controller/.test(lower)) {
      return 'nintendo';
    }
    if (/dualshock|dualsense|playstation/.test(lower)) {
      return 'sony';
    }
    if (/xbox|xinput/.test(lower)) {
      return 'xbox';
    }

    return 'xbox';
  }

  /**
   * @param {string} id
   * @returns {PadLayout}
   */
  function layoutForPad(id) {
    return padOverrides[id] || detectPadLayout(id);
  }

  // Nintendo layout swaps face buttons 0↔1 and 2↔3 so the right-thumb button
  // ends up at index 0 (the "confirm" index Xbox-targeted games hardcode).
  function installGamepadRemap() {
    const origGetGamepads = navigator.getGamepads?.bind(navigator);
    if (!origGetGamepads) {
      return;
    }

    /**
     * @param {any[]} arr
     * @param {number} i
     * @param {number} j
     */
    const swap = (arr, i, j) => {
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    };

    /** @param {Gamepad | null} pad */
    const wrapPad = (pad) => {
      if (!pad || layoutForPad(pad.id) !== 'nintendo') {
        return pad;
      }

      const buttons = pad.buttons.slice();
      if (buttons.length >= 2) {
        swap(buttons, 0, 1);
      }

      if (buttons.length >= 4) {
        swap(buttons, 2, 3);
      }

      return new Proxy(pad, {
        get: (t, p) => {
          if (p === 'buttons') {
            return buttons;
          }
          const v = /** @type {any} */ (t)[p];
          return typeof v === 'function' ? v.bind(t) : v;
        },
      });
    };

    navigator.getGamepads = () => {
      const pads = origGetGamepads();
      if (!pads) {
        return pads;
      }

      const out = Array.prototype.slice.call(pads);
      for (let i = 0; i < out.length; i++) {
        out[i] = wrapPad(out[i]);
      }

      return out;
    };
  }

  // The proxy closes our WS when the host revokes us or changes our role.
  // Reload — not redirect home — so the next request re-runs the proxy's
  // participant lookup: kicked → server redirects to /, role change → new
  // role applied, session dead → proxy 404 falls back to /.
  function leave() {
    if (navigated) {
      return;
    }

    navigated = true;
    try {
      document.exitPointerLock?.();
    } catch {}
    setTimeout(() => {
      window.location.reload();
    }, 800);
  }

  function scheduleLeave() {
    if (disconnectTimer || navigated) {
      return;
    }

    disconnectTimer = setTimeout(() => {
      disconnectTimer = null;
      leave();
    }, 2500);
  }

  function cancelLeave() {
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
  }

  // The socket lives in a worker, but Selkies publishes its transport on window
  // at every (re)connect.
  function installDisconnectWatchdog() {
    let transport = w.selkiesTransport;
    Object.defineProperty(w, 'selkiesTransport', {
      configurable: true,
      get: () => transport,
      set: (/** @type {EventTarget | undefined} */ next) => {
        transport = next;
        let opened = false;
        next?.addEventListener('open', () => {
          opened = true;
          cancelLeave();
        });
        next?.addEventListener('close', () => {
          if (!opened) {
            return;
          }

          // Selkies reconnects by itself, which would keep a guest on the role
          // this page was loaded with.
          if (wispRole) {
            leave();
          } else {
            scheduleLeave();
          }
        });
      },
    });
  }

  // Selkies only answers this request over WebSocket, though it measures the same figures.
  /** @param {any} target */
  function answerWebRTCStats(target) {
    const stats = { latest: w.stream_stats?.latest ?? null, clientFps: w.fps, isVideoPipelineActive: true };
    target.postMessage({ type: 'stats', data: stats }, window.location.origin);
  }

  /** @type {object | null} */
  let lastServerSettings = null;

  // Acts on the HUD→inject control messages. Returns true when `data` was a
  // hud:* message (handled or not), so the iframe path knows not to re-emit it.
  /** @param {any} data @returns {boolean} */
  function handleHudControlMessage(data) {
    if (typeof data.type !== 'string') {
      return false;
    }
    if (data.type === 'hud:ready') {
      const target = iframe.contentWindow;
      if (lastServerSettings && target) {
        target.postMessage(lastServerSettings, window.location.origin);
      }
      return true;
    }
    if (data.type === 'hud:fullscreen') {
      toggleFullscreen();
      return true;
    }
    if (data.type === 'hud:toast') {
      showToast(data.message, data.kind);
      return true;
    }
    if (data.type === 'hud:stats') {
      showStats(Array.isArray(data.items) ? data.items : []);
      return true;
    }
    if (data.type === 'hud:requestFileUpload') {
      window.dispatchEvent(new CustomEvent('requestFileUpload'));
      return true;
    }
    if (data.type === 'hud:inputRemap') {
      setInputRemap(data.keyboardLayout, data.gamepadLayouts);
      return true;
    }
    if (data.type === 'hud:captureStrings') {
      if (data.strings && typeof data.strings === 'object') {
        captureStrings = { ...captureStrings, ...data.strings };
      }
      return true;
    }
    return data.type.indexOf('hud:') === 0;
  }

  /** @param {MessageEvent} event */
  function onMessage({ data, origin, source }) {
    if (origin !== window.location.origin) {
      return;
    }

    if (!data || typeof data !== 'object') {
      return;
    }

    if (source === window && data.type === 'serverSettings') {
      lastServerSettings = data;
    }

    if (source === iframe.contentWindow) {
      if (data.type === 'getStats' && w.__SELKIES_STREAMING_MODE__ === 'webrtc') {
        answerWebRTCStats(iframe.contentWindow);
        return;
      }
      if (handleHudControlMessage(data)) {
        return;
      }
      // Re-emit on the parent's own window so Selkies' core (which ignores
      // cross-window sources) actually receives it.
      window.postMessage(data, window.location.origin);
      return;
    }

    if (source === window && RELAY.indexOf(data.type) >= 0 && iframe.contentWindow) {
      iframe.contentWindow.postMessage(data, window.location.origin);
    }
  }

  // When the HUD is open and focus is in the parent (user opened via shortcut),
  // Escape lives in the parent and would leak to Selkies/VM. Intercept it here
  // and forward as hud:toggle. The iframe has its own Escape handler for when
  // it actually has focus (after a click inside the HUD).
  /** @param {KeyboardEvent} e */
  function onParentEscape(e) {
    if (!hudPanelOpen || e.key !== 'Escape') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    postToHud('hud:toggle');
  }

  /** @param {KeyboardEvent} e */
  function onHudShortcut(e) {
    if (!e.metaKey || !e.altKey) {
      return;
    }
    const key = (e.key || '').toLowerCase();
    if (!SHORTCUT_KEYS.has(key)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (key === 'o') {
      // While playing (locked), the toggle frees the cursor and opens the HUD
      // so it's clickable; otherwise it's the plain handle/panel toggle.
      if (pointerLocked) {
        document.exitPointerLock?.();
        recaptureOnMenuClose = true;
        postToHud('hud:open');
      } else {
        postToHud('hud:toggle');
      }
    } else if (key === 'w') {
      // Release the pointer without opening the menu. Works in every mode
      // (Escape only releases in windowed and is reserved for the game in
      // fullscreen), so it's the canonical "free the cursor" shortcut.
      freedByUser = true;
      document.exitPointerLock?.();
    } else if (key === 'q') {
      postToHud('hud:quit');
    } else if (key === 'h') {
      postToHud('hud:home');
    } else if (key === 'f') {
      toggleFullscreen();
    }
  }

  function onWindowFocus() {
    releaseStuckModifiers();
    resumeMedia();
    // If focus was away for more than 8 s the stream may have stalled — ask the
    // HUD to restart the video pipeline if it's dead.
    if (blurAt > 0 && performance.now() - blurAt > 8000) {
      postToHud('hud:resumeStream');
    }
    blurAt = 0;
    document.addEventListener('pointerdown', resumeMedia, { once: true, capture: true });
    document.addEventListener('keydown', resumeMedia, { once: true, capture: true });
  }

  // Lock keyboard in fullscreen so OS shortcuts (Cmd/Win, Alt+Tab) pass
  // through to the VM instead of being intercepted by the host.
  function onFullscreenChange() {
    if (!nav.keyboard) {
      return;
    }
    if (document.fullscreenElement) {
      nav.keyboard.lock?.();
    } else {
      nav.keyboard.unlock?.();
    }
  }

  // Selkies exposes its live input handler on window.webrtcInput. It carries the
  // element it locks (`element`).
  function selkiesInput() {
    const i = /** @type {any} */ (w).webrtcInput;
    return i?.element ? i : null;
  }

  /** @typedef {{ curdata?: string, handle?: string | number }} AppCursor */

  // An app hides its cursor by having none, or, as most X11 games do, a transparent one.
  /** @param {AppCursor} cursor */
  async function isHiddenCursor({ curdata, handle }) {
    if (!curdata || Number(handle) === 0) {
      return true;
    }

    const png = Uint8Array.from(atob(curdata), (char) => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!ctx) {
      return false;
    }

    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    for (let alpha = 3; alpha < data.length; alpha += 4) {
      if (data[alpha] > 0) {
        return false;
      }
    }
    return true;
  }

  // Selkies publishes its input handler on window, a new one at every reconnection.
  function watchSelkiesInput() {
    let input = w.webrtcInput;
    Object.defineProperty(w, 'webrtcInput', {
      configurable: true,
      enumerable: true,
      get: () => input,
      set: (next) => {
        input = next;
        if (next) {
          wakeWheel(next);
        }
        if (next?.updateServerCursor && captureEligible) {
          watchAppCursor(next);
        }
      },
    });
    window.addEventListener('pointermove', () => (wheelAsleep = true), { capture: true, passive: true });
  }

  // Selkies hands every cursor change of the session to its input handler.
  /** @param {any} input */
  function watchAppCursor(input) {
    /** @type {AppCursor | null} */
    let latest = null;
    const update = input.updateServerCursor.bind(input);
    input.updateServerCursor = (/** @type {AppCursor} */ cursor) => {
      latest = cursor;
      isHiddenCursor(cursor).then((hidden) => {
        if (latest === cursor) {
          onAppCursor(hidden);
        }
      });
      return update(cursor);
    };
  }

  // Once the pointer has moved, X11 apps and Steam ignore the next notch of the wheel: they only
  // use it to learn where the wheel is. A scroll too small to see teaches them beforehand.
  /** @param {any} input */
  function wakeWheel(input) {
    for (const name of ['_triggerMouseWheel', '_triggerHorizontalMouseWheel']) {
      const trigger = input[name]?.bind(input);
      if (!trigger) {
        continue;
      }

      input[name] = (/** @type {string} */ direction, /** @type {number} */ magnitude) => {
        const now = performance.now();
        if (input.fingerScroll && (wheelAsleep || now - lastNotchAt > 1000)) {
          input._flushCoalescedMouseMove?.();
          input.send('sf,0.00,0.01');
          input.send('sfe');
        }
        wheelAsleep = false;
        lastNotchAt = now;
        trigger(direction, magnitude);
      };
    }
  }

  /** @param {boolean} hidden */
  function onAppCursor(hidden) {
    if (hidden === appHidesCursor) {
      return;
    }

    appHidesCursor = hidden;
    if (!hidden) {
      if (pointerLocked) {
        document.exitPointerLock();
      }
    } else if (!freedByUser) {
      // Browsers refuse this until a click unless the page itself ended the last lock.
      requestCapture();
    }
  }

  // Replicate Selkies' own Ctrl+Shift+Click capture using its instance: lock the
  // exact element it expects, so its pointerlockchange handler switches to
  // relative mouse.
  async function requestCapture() {
    const input = selkiesInput();
    if (!captureEligible || !appHidesCursor || pointerLocked || hudPanelOpen || !input) {
      return;
    }

    try {
      // unadjustedMovement bypasses OS mouse acceleration so in-game deltas are
      // 1:1 — baking acceleration into the deltas was the erratic-sensitivity bug.
      await input.element.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await input.element.requestPointerLock();
      } catch {}
    }
  }

  /** @param {PointerEvent} e */
  function onStreamPointerDown(e) {
    // Left button only; don't swallow the event — Selkies still forwards it to
    // the VM as a normal in-game click.
    if (e.button !== 0) {
      return;
    }
    freedByUser = false;
    requestCapture();
  }

  function onPointerLockChange() {
    pointerLocked = document.pointerLockElement != null;
    if (pointerLocked) {
      showCaptureHint();
    } else {
      hideCaptureHint();
    }
    postToHud(pointerLocked ? 'hud:captured' : 'hud:released');
  }

  function ensureCaptureHint() {
    if (captureHint) {
      return captureHint;
    }

    const host = document.createElement('div');
    host.style.cssText =
      'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483644;display:none;background:rgba(15,15,18,.82);color:#fff;padding:8px 14px;border-radius:9999px;font:500 13px system-ui,-apple-system,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);backdrop-filter:blur(8px);pointer-events:none;opacity:0;transition:opacity .25s ease;';
    (document.body || document.documentElement).appendChild(host);
    captureHint = host;
    return host;
  }

  // Brief, self-dismissing nudge shown the moment the pointer is captured —
  // tells the player how to get back to the menu (which also frees the cursor).
  function showCaptureHint() {
    if (!captureEligible) {
      return;
    }

    const host = ensureCaptureHint();
    host.textContent = captureStrings.releaseHint;
    host.style.display = 'block';
    requestAnimationFrame(() => {
      host.style.opacity = '1';
    });

    if (captureHintTimer) {
      clearTimeout(captureHintTimer);
    }
    captureHintTimer = setTimeout(hideCaptureHint, 2600);
  }

  function hideCaptureHint() {
    if (captureHintTimer) {
      clearTimeout(captureHintTimer);
      captureHintTimer = null;
    }

    if (!captureHint) {
      return;
    }

    captureHint.style.opacity = '0';
    setTimeout(() => {
      if (captureHint && captureHint.style.opacity === '0') {
        captureHint.style.display = 'none';
      }
    }, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHud, { once: true });
  } else {
    mountHud();
  }

  discoverHostLayout();
  installGamepadRemap();
  installDisconnectWatchdog();
  neutralizeSelkiesInputOnDesktop();

  // On page load (not just on window.focus), clear any modifier the VM may
  // think is held — the container's X server persists across browser
  // navigations, so resuming a session can inherit phantom state.
  releaseStuckModifiers();

  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('pointerdown', primeClipboard, { once: true, capture: true });
  document.addEventListener('keydown', primeClipboard, { once: true, capture: true });

  document.addEventListener(
    'pause',
    ({ target }) => {
      if (target instanceof HTMLVideoElement && target.id === 'stream' && target.srcObject instanceof MediaStream && target.srcObject.active && !document.hidden) {
        target.play().catch(() => {});
      }
    },
    true,
  );
  window.addEventListener('focus', onWindowFocus);
  // Tab hidden → visible (e.g. user switches back from another Chrome tab).
  // `focus` already handles OS window refocus; visibilitychange catches the
  // tab-switch path where the window itself never loses focus.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      resumeMedia();
    }
  });

  // Single blur handler: record when focus was lost (for stream-stall detection
  // in onWindowFocus) and exit pointer lock if captured.
  window.addEventListener('blur', () => {
    blurAt = performance.now();
    if (captureEligible && pointerLocked) {
      try {
        document.exitPointerLock?.();
      } catch {}
    }
  });

  window.addEventListener('hud:size', (event) => {
    const { mode, geometry } = /** @type {CustomEvent} */ (event).detail;
    applyIframeGeometry(mode, geometry);
  });
  window.addEventListener('message', onMessage);
  window.addEventListener('keydown', onAzertyNumrowFix, true);
  window.addEventListener('keyup', onAzertyNumrowFix, true);
  window.addEventListener('keydown', onKeyboardRemap, true);
  window.addEventListener('keyup', onKeyboardRemap, true);
  window.addEventListener('keydown', onHudShortcut, true);
  window.addEventListener('keydown', onParentEscape, true);

  watchSelkiesInput();
  if (captureEligible) {
    document.addEventListener('pointerdown', onStreamPointerDown, true);
    document.addEventListener('pointerlockchange', onPointerLockChange);
  }

  // Gamepad.id is verbose: Chrome appends "(Vendor: 045e ...)" after the name,
  // Firefox prepends "xxxx-xxxx-" (vendor-product hex IDs). Strip both so the
  // toast shows just the human-readable label.
  /** @param {Gamepad} pad */
  const padDisplayName = (pad) => {
    const stripped = (pad.id || 'Gamepad').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '');
    return stripped.split('(')[0]?.trim() || 'Gamepad';
  };
  window.addEventListener('gamepadconnected', ({ gamepad }) => showToast(`${padDisplayName(gamepad)} connected`, 'success'));
  window.addEventListener('gamepaddisconnected', ({ gamepad }) => showToast(`${padDisplayName(gamepad)} disconnected`, 'warning'));
})();
