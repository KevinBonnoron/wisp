const UNITS = [
  ['year', 31536000],
  ['month', 2592000],
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
] as const;

export function relativeTime(date: string | null | undefined, locale: string): string {
  if (!date) {
    return '';
  }
  const timestamp = Date.parse(date.replace(' ', 'T'));
  if (!Number.isFinite(timestamp)) {
    return '';
  }
  const seconds = Math.max(0, (Date.now() - timestamp) / 1000);
  const [unit, size] = UNITS.find(([, unitSize]) => seconds >= unitSize) ?? (['second', 1] as const);
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-Math.floor(seconds / size), unit);
}
