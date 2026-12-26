import { useLiveQuery } from '@tanstack/react-db';
import { useQuery } from '@tanstack/react-query';
import { type CatalogEntry, type CatalogSourceInfo, listCatalog, listCatalogSources } from '@/clients/catalog.client';
import { catalogSourcesCollection } from '@/collections';

function useSourcesSignature(): string {
  const { data: sources = [] } = useLiveQuery((q) => q.from({ s: catalogSourcesCollection }));
  return sources
    .map((s) => `${s.id}:${s.enabled ? '1' : '0'}`)
    .sort()
    .join(',');
}

export function useCatalog() {
  return useQuery<CatalogEntry[]>({
    queryKey: ['catalog', useSourcesSignature()],
    queryFn: ({ signal }) => listCatalog(signal),
    staleTime: 10 * 60 * 1000,
  });
}

export function useCatalogSources() {
  return useQuery<CatalogSourceInfo[]>({
    queryKey: ['catalog-sources-meta', useSourcesSignature()],
    queryFn: ({ signal }) => listCatalogSources(signal),
    staleTime: 60 * 1000,
  });
}
