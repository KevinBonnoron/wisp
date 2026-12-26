import type { AppSpec, Volume } from './types';

export function appDescription({ translations, defaultLocale = 'en' }: AppSpec, locale: string): string {
  return translations?.[locale]?.description ?? translations?.[defaultLocale]?.description ?? translations?.en?.description ?? '';
}

export function volumeLabel(spec: AppSpec | null, { id, containerPath }: Pick<Volume, 'id' | 'containerPath'>, locale: string): string {
  const label = (language: string) => {
    const value = spec?.translations?.[language]?.volumes?.[id];
    return typeof value === 'string' ? value : undefined;
  };
  return label(locale) ?? label(spec?.defaultLocale ?? 'en') ?? label('en') ?? containerPath;
}

export function matchesSearch(spec: AppSpec, search: string, locale: string): boolean {
  const query = search.trim().toLowerCase();
  return !query || spec.name.toLowerCase().includes(query) || appDescription(spec, locale).toLowerCase().includes(query);
}
