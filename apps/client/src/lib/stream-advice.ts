import { useCallback, useEffect, useRef, useState } from 'react';
import type { SelkiesStats } from '@/lib/selkies-bridge';
import { type StreamSize, videoMbps } from '@/lib/stream-quality';
import type { HudPrefs } from '@/lib/types';

export type StutterCause = 'network' | 'device' | 'server';

export type LighterSetting = { manualResolution: StreamSize } | { framerate: number };

export interface StreamAdvice {
  cause: StutterCause;
  setting: LighterSetting;
}

const WINDOW_SECONDS = 10;
const STUTTERS_TO_ADVISE = 5;
// A change restarts the video, which stutters by itself.
const SETTLE_MS = 15_000;
// The server only sends what changes: below this, the picture is nearly still.
const MOVING_FPS = 10;
const LOWER_RESOLUTIONS: StreamSize[] = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1600, height: 900 },
  { width: 1280, height: 720 },
];

export function stutterCause(latest: SelkiesStats['latest'], framerate: number, chosenMbps: number): StutterCause | null {
  const { encoded_fps: sent = 0, fps: shown = 0, rtt_ms = 0, decode_ms = 0, pipeline_ms = 0, target_mbps = chosenMbps, throttled = false } = latest ?? {};
  if (sent < MOVING_FPS) {
    return null;
  }

  const frameMs = 1000 / framerate;
  if (throttled || shown < sent * 0.75) {
    const isDecoderBehind = decode_ms > 3 * frameMs;
    const isPathSlow = throttled || rtt_ms > 100 || target_mbps < chosenMbps / 2;
    return isPathSlow && !isDecoderBehind ? 'network' : 'device';
  }

  return pipeline_ms > frameMs ? 'server' : null;
}

function mostFrequent(causes: StutterCause[]): StutterCause {
  const count = (cause: StutterCause) => causes.filter((other) => other === cause).length;
  return causes.reduce((best, cause) => (count(cause) > count(best) ? cause : best));
}

export function lighterSetting(cause: StutterCause, prefs: HudPrefs, size: StreamSize): LighterSetting | null {
  if (prefs.framerate > 60) {
    return { framerate: 60 };
  }

  // Selkies already fits the bitrate to a slow path: at 4 Mbit/s, only fewer frames stopped the
  // stutter, not a lower quality or resolution.
  if (cause !== 'network') {
    const { width, height } = prefs.manualResolution ?? size;
    const smaller = LOWER_RESOLUTIONS.find((candidate) => candidate.width * candidate.height <= width * height * 0.75);
    if (smaller) {
      return { manualResolution: smaller };
    }
  }

  return prefs.framerate > 30 ? { framerate: 30 } : null;
}

export function useStreamAdvice(stats: SelkiesStats | null, prefs: HudPrefs, size: StreamSize) {
  const [advice, setAdvice] = useState<StreamAdvice | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const samples = useRef<(StutterCause | null)[]>([]);
  const lastSampleAt = useRef(0);
  const quietUntil = useRef(0);
  const current = useRef({ prefs, size });
  current.current = { prefs, size };

  useEffect(() => {
    const latest = stats?.latest;
    if (dismissed || !latest || latest.t === lastSampleAt.current) {
      return;
    }

    lastSampleAt.current = latest.t ?? 0;
    // A hidden tab shows no frame at all.
    if (window.parent.document.hidden || performance.now() < quietUntil.current) {
      samples.current = [];
      return;
    }

    const { prefs, size } = current.current;
    const chosenMbps = videoMbps(prefs.videoQuality, prefs.manualResolution ?? size, prefs.framerate);
    samples.current = [...samples.current, stutterCause(latest, prefs.framerate, chosenMbps)].slice(-WINDOW_SECONDS);
    const stutters = samples.current.filter((cause) => cause !== null);
    if (stutters.length >= STUTTERS_TO_ADVISE) {
      const cause = mostFrequent(stutters);
      const setting = lighterSetting(cause, prefs, size);
      setAdvice((shown) => shown ?? (setting && { cause, setting }));
    } else if (stutters.length === 0 && samples.current.length === WINDOW_SECONDS) {
      setAdvice(null);
    }
  }, [stats, dismissed]);

  const settle = useCallback(() => {
    samples.current = [];
    quietUntil.current = performance.now() + SETTLE_MS;
    setAdvice(null);
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    setAdvice(null);
  }, []);

  return { advice, settle, dismiss };
}
