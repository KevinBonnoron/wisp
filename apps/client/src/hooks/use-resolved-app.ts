import { useMemo } from 'react';
import type { CatalogEntry } from '@/clients/catalog.client';
import { useCatalog } from '@/hooks/use-catalog';
import { findCatalogEntry, resolveIconUrl, resolveSpec } from '@/lib/effective-spec';
import type { AppRecord, AppSpec } from '@/lib/types';

export interface ResolvedApp {
  record: AppRecord;
  catalogEntry: Pick<CatalogEntry, 'spec'> | undefined;
  upgradeVersion?: string;
  spec: AppSpec | null;
  iconUrl: string;
}

export function resolveApp(app: AppRecord, catalog: CatalogEntry[]): ResolvedApp {
  const latest = findCatalogEntry(app, catalog);
  const catalogEntry = app.catalogSpec ? { spec: app.catalogSpec } : undefined;
  return {
    record: app,
    catalogEntry,
    upgradeVersion: latest && latest.upgradeFrom === app.version ? latest.spec.version : undefined,
    spec: resolveSpec(app, catalogEntry),
    iconUrl: resolveIconUrl(app, latest),
  };
}

export function useResolvedApp(app: AppRecord): ResolvedApp;
export function useResolvedApp(app: AppRecord | null | undefined): ResolvedApp | null;
export function useResolvedApp(app: AppRecord | null | undefined): ResolvedApp | null {
  const { data: catalog = [] } = useCatalog();
  return useMemo(() => (app ? resolveApp(app, catalog) : null), [app, catalog]);
}

export function useResolvedApps(apps: AppRecord[]): ResolvedApp[] {
  const { data: catalog = [] } = useCatalog();
  return useMemo(() => apps.map((app) => resolveApp(app, catalog)), [apps, catalog]);
}
