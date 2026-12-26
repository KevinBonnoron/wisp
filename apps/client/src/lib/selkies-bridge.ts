import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isHudEmbedded } from '@/lib/hud-embed';
import { JPEG_QUALITY, type StreamSize, videoMbps } from '@/lib/stream-quality';
import type { HudPrefs } from '@/lib/types';

const STATS_POLL_MS = 1000;
const STATS_HISTORY_LEN = 900;

// Kept per device, as it depends on what the browser decodes. Selkies forgets it with the session.
const ENCODER_KEY = 'wisp:video-format';

// Data of Selkies' `stats` message. `latest` holds the last second's figures,
// null until the first sample after `statsOpen`.
export interface SelkiesStats {
  latest?: {
    t?: number;
    rtt_ms?: number;
    mbps?: number;
    cpu_percent?: number;
    gpu_percent?: number;
    // Frames the server sent and this page showed.
    encoded_fps?: number;
    fps?: number;
    decode_ms?: number;
    pipeline_ms?: number;
    // What Selkies aims for, lowered from the chosen bitrate on a slow path.
    target_mbps?: number;
    // The server holds frames back because the previous ones have not arrived.
    throttled?: boolean;
  } | null;
  clientFps?: number;
  isVideoPipelineActive?: boolean;
  encoderName?: string;
}

export interface SelkiesServerSettings {
  encoder?: { value?: string; allowed?: string[] };
  framerate?: { min?: number; max?: number };
}

function postToCore(message: object) {
  if (!isHudEmbedded()) {
    return;
  }

  window.parent.postMessage(message, window.location.origin);
}

const SETTINGS_FIELDS: ReadonlyArray<[keyof HudPrefs, string]> = [
  ['framerate', 'framerate'],
  ['clipboardIn', 'clipboard_in_enabled'],
  ['clipboardOut', 'clipboard_out_enabled'],
  ['binaryClipboard', 'enable_binary_clipboard'],
  ['scalingDpi', 'scaling_dpi'],
];

// The bitrate is a ceiling: Selkies lowers it by itself on a slow path. Its own shortcuts include
// a gaming mode that captures the mouse on every click, even over menus.
const FIXED_SETTINGS = { rate_control_mode: 'cbr', use_browser_cursors: true, keyboard_shortcuts: false };

interface AppliedPrefs {
  prefs: HudPrefs;
  mbps: number;
}

function shallowEqual<T>(a: T, b: T): boolean {
  if (a === b) {
    return true;
  }

  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }

  const aKeys = Object.keys(a as object);
  const bKeys = Object.keys(b as object);
  if (aKeys.length !== bKeys.length) {
    return false;
  }

  for (const k of aKeys) {
    if ((a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]) {
      return false;
    }
  }

  return true;
}

function resolutionEqual(a: HudPrefs['manualResolution'], b: HudPrefs['manualResolution']): boolean {
  if (a === b) {
    return true;
  }

  if (!a || !b) {
    return false;
  }

  return a.width === b.width && a.height === b.height;
}

// Translates the user's HUD prefs into the postMessage envelopes Selkies'
// core consumes. Only sends messages whose underlying fields changed since
// the previous apply — Selkies treats a full `settings` push or a
// `resetResolutionToWindow` as a stream reset (clears decoders, re-pushes
// resolution), so re-sending them on every pref toggle visibly restarts the
// Selkies canvas.
function applyPrefsToSelkies({ prefs, mbps }: AppliedPrefs, applied: AppliedPrefs | null) {
  const previous = applied?.prefs;
  // Consumed by the proxy-injected parent script (proxy.go), not by Selkies' core.
  // The parent intercepts any `hud:*` message before relaying to Selkies.
  if (!previous || previous.keyboardLayout !== prefs.keyboardLayout || !shallowEqual(previous.gamepadLayouts, prefs.gamepadLayouts)) {
    postToCore({ type: 'hud:inputRemap', keyboardLayout: prefs.keyboardLayout, gamepadLayouts: prefs.gamepadLayouts });
  }

  if (!previous || previous.audioEnabled !== prefs.audioEnabled) {
    postToCore({ type: 'pipelineControl', pipeline: 'audio', enabled: prefs.audioEnabled });
  }

  if (!previous || previous.audioOutputDeviceId !== prefs.audioOutputDeviceId) {
    postToCore({ type: 'audioDeviceSelected', context: 'output', deviceId: prefs.audioOutputDeviceId });
  }

  // Before the microphone starts, so it opens on the chosen device.
  if (!previous || previous.microphoneDeviceId !== prefs.microphoneDeviceId) {
    postToCore({ type: 'audioDeviceSelected', context: 'input', deviceId: prefs.microphoneDeviceId });
  }

  if (!previous || previous.microphoneEnabled !== prefs.microphoneEnabled) {
    postToCore({ type: 'pipelineControl', pipeline: 'microphone', enabled: prefs.microphoneEnabled });
  }

  if (!previous || previous.gamepadEnabled !== prefs.gamepadEnabled) {
    postToCore({ type: 'gamepadControl', enabled: prefs.gamepadEnabled });
  }

  const settings: Record<string, unknown> = previous ? {} : { ...FIXED_SETTINGS };
  for (const [prefKey, settingsKey] of SETTINGS_FIELDS) {
    if (!previous || previous[prefKey] !== prefs[prefKey]) {
      settings[settingsKey] = prefs[prefKey];
    }
  }

  if (applied?.mbps !== mbps) {
    settings.video_bitrate = mbps * 1000;
  }

  if (previous?.videoQuality !== prefs.videoQuality) {
    settings.jpeg_quality = JPEG_QUALITY[prefs.videoQuality];
  }

  if (Object.keys(settings).length > 0) {
    postToCore({ type: 'settings', settings });
  }

  if (!previous || !resolutionEqual(previous.manualResolution, prefs.manualResolution)) {
    if (prefs.manualResolution) {
      postToCore({ type: 'setManualResolution', width: prefs.manualResolution.width, height: prefs.manualResolution.height });
    } else {
      postToCore({ type: 'resetResolutionToWindow' });
    }
  }
}

export interface StatsHistory {
  fps: number[];
  latency: number[];
  bandwidth: number[];
  cpu: number[];
  gpu: number[];
}

export interface SelkiesBridge {
  stats: SelkiesStats | null;
  getHistory: (maxSamples: number) => StatsHistory;
  serverSettings: SelkiesServerSettings | null;
  ready: boolean;
  videoActive: boolean;
  applyPrefs: (prefs: HudPrefs, windowSize: StreamSize) => void;
  setEncoder: (encoder: string) => void;
  restartVideo: () => void;
  showVirtualKeyboard: () => void;
}

// Ring buffer — O(1) writes, no GC pressure from array copies.
// Materialized into arrays only at render time, and only when the stats panel
// is actually visible (callers never call getHistory while the panel is closed).
const RING_KEYS = ['fps', 'latency', 'bandwidth', 'cpu', 'gpu'] as const;
type RingKey = (typeof RING_KEYS)[number];

interface Ring {
  fps: Float64Array;
  latency: Float64Array;
  bandwidth: Float64Array;
  cpu: Float64Array;
  gpu: Float64Array;
  head: number;
  count: number;
}

function makeRing(): Ring {
  return {
    fps: new Float64Array(STATS_HISTORY_LEN),
    latency: new Float64Array(STATS_HISTORY_LEN),
    bandwidth: new Float64Array(STATS_HISTORY_LEN),
    cpu: new Float64Array(STATS_HISTORY_LEN),
    gpu: new Float64Array(STATS_HISTORY_LEN),
    head: 0,
    count: 0,
  };
}

function ringWrite(ring: Ring, key: RingKey, v: number | null | undefined) {
  ring[key][ring.head] = v ?? Number.NaN;
}

function ringAdvance(ring: Ring) {
  ring.head = (ring.head + 1) % STATS_HISTORY_LEN;
  if (ring.count < STATS_HISTORY_LEN) {
    ring.count++;
  }
}

function ringRead(ring: Ring, key: RingKey, n: number): number[] {
  const count = Math.min(ring.count, n);
  const out = new Array<number>(count);
  const start = ring.count < STATS_HISTORY_LEN ? ring.count - count : (ring.head - count + STATS_HISTORY_LEN) % STATS_HISTORY_LEN;
  for (let i = 0; i < count; i++) {
    out[i] = ring[key][(start + i) % STATS_HISTORY_LEN];
  }
  return out;
}

// Thin live channel to Selkies' core via postMessage. Tracks readiness (the
// first `serverSettings` arrival) and surfaces stats; everything user-facing
// flows through HUD prefs and applyPrefs.
export function useSelkiesBridge(): SelkiesBridge {
  const [stats, setStats] = useState<SelkiesStats | null>(null);
  const [ring] = useState(makeRing);
  const [serverSettings, setServerSettings] = useState<SelkiesServerSettings | null>(null);
  const [ready, setReady] = useState(false);
  const [videoActive, setVideoActive] = useState(false);

  useEffect(() => {
    let lastReply = 0;
    let lastSample = 0;
    let timestamp: number | undefined;
    const staleAfter = 3 * STATS_POLL_MS;

    function record(next: SelkiesStats) {
      ringWrite(ring, 'fps', next.clientFps);
      ringWrite(ring, 'latency', next.latest?.rtt_ms);
      ringWrite(ring, 'bandwidth', next.latest?.mbps);
      ringWrite(ring, 'cpu', next.latest?.cpu_percent);
      ringWrite(ring, 'gpu', next.latest?.gpu_percent);
      ringAdvance(ring);
      setStats(next);
    }

    function onMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) {
        return;
      }

      const data = ev.data as { type?: string; data?: SelkiesStats; payload?: SelkiesServerSettings; video?: boolean } | null;
      if (!data || typeof data !== 'object') {
        return;
      }

      if (data.type === 'serverSettings' && data.payload) {
        setReady(true);
        setServerSettings(data.payload);
      }

      // Push notification fired the instant the core (re)starts the video
      // pipeline — far ahead of the 1s stats poll, so consumers see a
      // restart without a perceptible lag.
      if (data.type === 'pipelineStatusUpdate' && typeof data.video === 'boolean') {
        setVideoActive(data.video);
      }

      if (data.type === 'stats' && data.data) {
        const next = data.data;
        if (typeof next.isVideoPipelineActive === 'boolean') {
          setVideoActive(next.isVideoPipelineActive);
        }
        lastReply = performance.now();
        // Selkies can keep answering polls with the same server sample while video is stalled.
        if (next.latest?.t == null || next.latest.t !== timestamp) {
          timestamp = next.latest?.t;
          lastSample = lastReply;
        }
        record(lastReply - lastSample >= staleAfter ? { ...next, latest: null } : next);
      }
    }
    window.addEventListener('message', onMessage);
    // The core announces its settings once, possibly before this HUD loaded:
    // the injected script answers with the ones it kept.
    postToCore({ type: 'hud:ready' });
    const tick = () => {
      if (lastReply && performance.now() - lastReply >= staleAfter) {
        record({});
      }
      postToCore({ type: 'getStats' });
    };
    let id: number | undefined;
    if (isHudEmbedded()) {
      postToCore({ type: 'statsOpen', open: true });
      tick();
      id = window.setInterval(tick, STATS_POLL_MS);
    }
    return () => {
      window.removeEventListener('message', onMessage);
      window.clearInterval(id);
    };
  }, [ring]);

  const lastAppliedRef = useRef<AppliedPrefs | null>(null);
  const applyPrefs = useCallback((prefs: HudPrefs, windowSize: StreamSize) => {
    const next = { prefs, mbps: videoMbps(prefs.videoQuality, prefs.manualResolution ?? windowSize, prefs.framerate) };
    applyPrefsToSelkies(next, lastAppliedRef.current);
    lastAppliedRef.current = next;
  }, []);

  const setEncoder = useCallback((encoder: string) => {
    localStorage.setItem(ENCODER_KEY, encoder);
    postToCore({ type: 'settings', settings: { encoder } });
  }, []);

  const allowedEncoders = serverSettings?.encoder?.allowed;
  const encoderRestoredRef = useRef(false);
  useEffect(() => {
    if (!allowedEncoders || encoderRestoredRef.current) {
      return;
    }

    encoderRestoredRef.current = true;
    const encoder = localStorage.getItem(ENCODER_KEY);
    if (encoder && allowedEncoders.includes(encoder)) {
      postToCore({ type: 'settings', settings: { encoder } });
    }
  }, [allowedEncoders]);

  const restartVideo = useCallback(() => {
    postToCore({ type: 'pipelineControl', pipeline: 'video', enabled: false });
    window.setTimeout(() => {
      postToCore({ type: 'pipelineControl', pipeline: 'video', enabled: true });
    }, 200);
  }, []);

  const showVirtualKeyboard = useCallback(() => {
    postToCore({ type: 'showVirtualKeyboard' });
  }, []);

  const getHistory = useCallback(
    (maxSamples: number): StatsHistory => ({
      fps: ringRead(ring, 'fps', maxSamples),
      latency: ringRead(ring, 'latency', maxSamples),
      bandwidth: ringRead(ring, 'bandwidth', maxSamples),
      cpu: ringRead(ring, 'cpu', maxSamples),
      gpu: ringRead(ring, 'gpu', maxSamples),
    }),
    [ring],
  );

  return useMemo(() => ({ stats, getHistory, serverSettings, ready, videoActive, applyPrefs, setEncoder, restartVideo, showVirtualKeyboard }), [stats, getHistory, serverSettings, ready, videoActive, applyPrefs, setEncoder, restartVideo, showVirtualKeyboard]);
}
