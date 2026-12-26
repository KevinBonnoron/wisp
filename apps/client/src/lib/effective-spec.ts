import type { CatalogEntry } from '@/clients/catalog.client';
import { type AppOverrides, type AppRecord, type AppSpec, isGroupedVolume, type Volume } from '@/lib/types';

export function isCatalogApp(app: Pick<AppRecord, 'catalogSource'>): boolean {
  return !!app.catalogSource;
}

// Adds the subfolders the catalog got since the app was configured.
function withCatalogMounts(override: Volume, base: Volume | undefined): Volume {
  if (!base || !isGroupedVolume(override) || !isGroupedVolume(base)) {
    return override;
  }

  const added = base.mounts.filter(({ name }) => !override.mounts.some((mount) => mount.name === name));
  return { ...override, mounts: [...override.mounts, ...added] };
}

export function mergeVolumes(base: Volume[] | undefined, overrides: Volume[] | undefined): Volume[] | undefined {
  if (!base && !overrides) {
    return undefined;
  }

  const map = new Map<string, Volume>();
  for (const v of base ?? []) {
    map.set(v.id, v);
  }
  for (const v of overrides ?? []) {
    map.set(v.id, withCatalogMounts(v, map.get(v.id)));
  }
  return Array.from(map.values());
}

export function resolveSpec(app: AppRecord, catalogEntry: Pick<CatalogEntry, 'spec'> | undefined): AppSpec | null {
  if (!isCatalogApp(app)) {
    return app.spec as AppSpec;
  }

  if (!catalogEntry) {
    return null;
  }

  const overrides = (app.spec ?? {}) as AppOverrides;
  const base = catalogEntry.spec;

  return {
    ...base,
    container: {
      image: overrides.container?.image ?? base.container.image,
      env: { ...(base.container.env ?? {}), ...(overrides.container?.env ?? {}) },
    },
    volumes: mergeVolumes(base.volumes, overrides.volumes),
    features: Object.fromEntries(Object.entries({ ...base.features, ...overrides.features }).filter(([, feature]) => feature !== null)),
  };
}

export function resolveIconUrl(app: AppRecord, catalogEntry: CatalogEntry | undefined): string {
  if (catalogEntry) {
    return catalogEntry.iconUrl;
  }

  const spec = app.spec as AppSpec;
  if (!spec?.icon) {
    return '';
  }

  if (spec.icon.startsWith('http://') || spec.icon.startsWith('https://') || spec.icon.startsWith('data:') || spec.icon.startsWith('/')) {
    return spec.icon;
  }

  return '';
}

export function findCatalogEntry(app: Pick<AppRecord, 'slug' | 'catalogSource'>, catalog: CatalogEntry[]): CatalogEntry | undefined {
  if (!app.catalogSource) {
    return undefined;
  }

  return catalog.find((entry) => entry.slug === app.slug && entry.catalogSource === app.catalogSource);
}
