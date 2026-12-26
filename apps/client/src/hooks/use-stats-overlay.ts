import { useEffect } from 'react';
import { isHudEmbedded } from '@/lib/hud-embed';
import type { SelkiesStats } from '@/lib/selkies-bridge';

function post(items: string[]) {
  window.parent.postMessage({ type: 'hud:stats', items }, window.location.origin);
}

function reading(value: number | undefined, decimals = 0) {
  return value != null && Number.isFinite(value) ? value.toFixed(decimals) : '—';
}

function toItems({ clientFps, latest }: SelkiesStats): string[] {
  return [`${reading(clientFps)} FPS`, `${reading(latest?.rtt_ms)} ms`, `${reading(latest?.mbps, 1)} Mbit/s`, `CPU ${reading(latest?.cpu_percent)} %`, `GPU ${reading(latest?.gpu_percent)} %`];
}

// The page around the HUD draws the figures: this window hides while a game holds the mouse.
export function useStatsOverlay(stats: SelkiesStats | null, enabled: boolean) {
  useEffect(() => {
    if (isHudEmbedded() && enabled && stats) {
      post(toItems(stats));
    }
  }, [stats, enabled]);

  useEffect(() => {
    if (isHudEmbedded() && enabled) {
      return () => post([]);
    }
  }, [enabled]);
}
