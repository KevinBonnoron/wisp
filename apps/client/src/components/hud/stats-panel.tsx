import { Activity, Cpu, Gauge, Wifi, Zap } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SelkiesBridge } from '@/lib/selkies-bridge';
import { cn } from '@/lib/utils';
import { StatCard } from './stat-card';

interface Props {
  bridge: SelkiesBridge;
}

const PERIODS = { '1m': 60, '5m': 300, '15m': 900 } as const;
type Period = keyof typeof PERIODS;

export function StatsPanel({ bridge }: Props) {
  const { t } = useTranslation();
  const { stats, getHistory } = bridge;
  const [period, setPeriod] = useState<Period>('1m');

  if (!stats) {
    return (
      <div className="flex items-center justify-center gap-2 px-2 py-1 text-center text-xs text-muted-foreground md:h-full md:flex-col md:rounded-lg md:border md:bg-muted/20 md:px-3 md:py-6">
        <Activity className="h-4 w-4 animate-pulse md:mb-2" />
        <span>{t('hud.overlay.general.statsLoading')}</span>
      </div>
    );
  }

  const fps = rounded(stats.clientFps);
  const { cpu_percent, gpu_percent, rtt_ms, mbps } = stats.latest ?? {};
  const cpu = rounded(cpu_percent);
  const gpu = rounded(gpu_percent);
  const latency = rounded(rtt_ms);
  const bandwidth = mbps != null && Number.isFinite(mbps) ? mbps : null;

  // getHistory materialises only the requested window from the ring buffer —
  // no allocation happens when this panel is not rendered (HUD closed).
  const sliceCount = PERIODS[period];
  const history = getHistory(sliceCount);
  const latencyWindow = history.latency;
  const jitter = computeJitter(latencyWindow);

  return (
    <div className="flex items-stretch gap-2 md:h-full md:flex-col">
      <div className="hidden items-center justify-between gap-2 md:flex">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t('hud.overlay.general.stats')}</span>
        <div className="flex gap-0.5 rounded-md border bg-muted/30 p-0.5">
          {(Object.keys(PERIODS) as Period[]).map((periodKey) => (
            <button key={periodKey} type="button" onClick={() => setPeriod(periodKey)} className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums transition', periodKey === period ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {periodKey}
            </button>
          ))}
        </div>
      </div>
      <StatCard icon={<Zap className="h-3.5 w-3.5" />} label={t('hud.overlay.general.statFps')} value={fps !== null ? `${fps}` : '—'} values={history.fps} accent="text-emerald-500" />
      <StatCard icon={<Gauge className="h-3.5 w-3.5" />} label={t('hud.overlay.general.statLatency')} value={latencyValue(latency, jitter)} values={latencyWindow} accent={latencyAccent(latency)} />
      <StatCard icon={<Wifi className="h-3.5 w-3.5" />} label={t('hud.overlay.general.statBandwidth')} value={bandwidth !== null ? `${bandwidth.toFixed(1)} Mbps` : '—'} values={history.bandwidth} accent="text-cyan-400" />
      <StatCard icon={<Cpu className="h-3.5 w-3.5" />} label={t('hud.overlay.general.statCpu')} value={cpu !== null ? `${cpu}%` : '—'} values={history.cpu} min={0} max={100} accent="text-sky-400" />
      <StatCard icon={<Activity className="h-3.5 w-3.5" />} label={t('hud.overlay.general.statGpu')} value={gpu !== null ? `${gpu}%` : '—'} values={history.gpu} min={0} max={100} accent="text-violet-400" />
    </div>
  );
}

function rounded(value: number | undefined): number | null {
  return value != null && Number.isFinite(value) ? Math.round(value) : null;
}

function computeJitter(values: number[]): number | null {
  let sum = 0;
  let pairs = 0;
  for (let i = 1; i < values.length; i++) {
    if (Number.isFinite(values[i]) && Number.isFinite(values[i - 1])) {
      sum += Math.abs(values[i] - values[i - 1]);
      pairs++;
    }
  }
  return pairs ? sum / pairs : null;
}

// Latency reads as `45 ±8 ms` — the ± term is the jitter, i.e. how much the
// round-trip swings between samples. It belongs to latency rather than standing
// as its own stat.
function latencyValue(latency: number | null, jitter: number | null): string {
  if (latency === null) {
    return '—';
  }

  if (jitter === null) {
    return `${latency} ms`;
  }

  return `${latency} ±${Math.round(jitter)} ms`;
}

function latencyAccent(latency: number | null): string {
  if (latency === null) {
    return 'text-muted-foreground';
  }

  if (latency >= 100) {
    return 'text-red-500';
  }

  if (latency >= 50) {
    return 'text-amber-400';
  }

  return 'text-emerald-500';
}
