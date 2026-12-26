import { randomId } from '@/lib/utils';

export interface EnvRow {
  id: string;
  key: string;
  value: string;
}

export function newEnvRow(): EnvRow {
  return { id: randomId(), key: '', value: '' };
}

export function toEnvRows(env: Record<string, string> = {}): EnvRow[] {
  return Object.entries(env).map(([key, value]) => ({ id: key, key, value }));
}

const isBlank = ({ key, value }: EnvRow) => !key.trim() && !value;

export function isEnvRowInvalid(row: EnvRow, rows: EnvRow[]): boolean {
  const key = row.key.trim();
  return !isBlank(row) && (!key || key.includes('=') || rows.some((other) => other.id !== row.id && other.key.trim() === key));
}

export function isEnvValid(rows: EnvRow[]): boolean {
  return !rows.some((row) => isEnvRowInvalid(row, rows));
}

export function toEnv(rows: EnvRow[]): Record<string, string> {
  return Object.fromEntries(rows.filter((row) => !isBlank(row)).map(({ key, value }) => [key.trim(), value]));
}
