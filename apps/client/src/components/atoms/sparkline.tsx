import { useMemo } from 'react';

interface Props {
  values: number[];
  width?: number;
  height?: number;
  min?: number;
  max?: number;
  className?: string;
}

export function Sparkline({ values, width = 120, height = 28, min, max, className }: Props) {
  const path = useMemo(() => buildPath(values, width, height, min, max), [values, width, height, min, max]);

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <title>Trend</title>
      {path.area ? <path d={path.area} fill="currentColor" fillOpacity="0.12" /> : null}
      {path.line ? <path d={path.line} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" /> : null}
    </svg>
  );
}

function buildPath(values: number[], w: number, h: number, minOverride?: number, maxOverride?: number): { line: string | null; area: string | null } {
  if (values.length === 0) {
    return { line: null, area: null };
  }

  let lo = minOverride ?? Infinity;
  let hi = maxOverride ?? -Infinity;
  if (minOverride === undefined || maxOverride === undefined) {
    for (const v of values) {
      if (!Number.isFinite(v)) {
        continue;
      }
      if (minOverride === undefined && v < lo) {
        lo = v;
      }
      if (maxOverride === undefined && v > hi) {
        hi = v;
      }
    }
  }
  const range = hi - lo || 1;
  const step = values.length > 1 ? w / (values.length - 1) : 0;
  const pad = 2;
  const drawH = h - pad * 2;

  let line = '';
  let area = '';
  let start = 0;
  let segment = '';
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      continue;
    }
    if (!segment) {
      start = i;
    }
    const y = pad + drawH - ((v - lo) / range) * drawH;
    segment += `${segment ? 'L' : 'M'}${(i * step).toFixed(2)} ${y.toFixed(2)}`;
    if (!Number.isFinite(values[i + 1])) {
      line += segment;
      if (i > start) {
        area += `${segment}L${(i * step).toFixed(2)} ${h}L${(start * step).toFixed(2)} ${h}Z`;
      }
      segment = '';
    }
  }
  return { line, area };
}
