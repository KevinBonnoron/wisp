import type { CatalogEntry } from '@/clients/catalog.client';
import type { AppOverrides, AppSpec } from '@/lib/types';
import { isValidImageRef } from '../image-autocomplete';
import { type EnvRow, isEnvValid, toEnv, toEnvRows } from './env-rows';
import { isIncomplete, toRow, toVolume, type VolumeRow } from './volume-rows';

export interface AppConfigValues {
  name: string;
  iconUrl: string;
  image: string;
  env: EnvRow[];
  volumes: VolumeRow[];
  features: Record<string, boolean>;
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

// A custom app may leave a per-user folder unnamed: it takes the app's name.
export function isVolumeInvalid(row: VolumeRow, isCatalogApp: boolean): boolean {
  return isIncomplete(row) && (isCatalogApp || row.scope === 'shared' || !row.containerPath.trim());
}

export function isInvalid(values: AppConfigValues, isCatalogApp: boolean): boolean {
  return !isValidImageRef(values.image) || !isEnvValid(values.env) || values.volumes.some((row) => isVolumeInvalid(row, isCatalogApp));
}

function isFeatureOn(feature: unknown): boolean {
  return typeof feature === 'object' && feature !== null && !('enabled' in feature && feature.enabled === false);
}

export function specToValues(spec: AppSpec): AppConfigValues {
  return {
    name: spec.name,
    iconUrl: spec.icon,
    image: spec.container.image,
    env: toEnvRows(spec.container.env),
    volumes: (spec.volumes ?? []).map(toRow),
    features: Object.fromEntries(Object.entries(spec.features ?? {}).map(([key, feature]) => [key, isFeatureOn(feature)])),
  };
}

export function initialValues(spec: AppSpec | null, entry: Pick<CatalogEntry, 'spec'> | undefined): AppConfigValues {
  if (!spec) {
    return { name: '', iconUrl: '', image: '', env: [], volumes: [{ id: 'config', scope: 'perUser', hostPath: '', containerPath: '/config', readOnly: false }], features: {} };
  }

  const values = specToValues(spec);
  const known = Object.keys(entry?.spec.features ?? {});
  return { ...values, features: { ...Object.fromEntries(known.map((key) => [key, false])), ...values.features } };
}

// Keeps only what differs from the catalog, so the app follows it on the rest.
export function toOverrides(values: AppConfigValues, base: AppSpec): AppOverrides {
  const image = values.image.trim();
  const baseEnv = base.container.env ?? {};
  const env = Object.fromEntries(Object.entries(toEnv(values.env)).filter(([key, value]) => baseEnv[key] !== value));
  const baseVolumes = new Map((base.volumes ?? []).map((volume) => [volume.id, JSON.stringify(toVolume(toRow(volume)))]));
  const volumes = values.volumes.map(toVolume).filter((volume) => baseVolumes.get(volume.id) !== JSON.stringify(volume));
  const features = Object.entries(values.features).filter(([key, enabled]) => enabled !== isFeatureOn(base.features?.[key]));

  return {
    container: { ...(image === base.container.image ? {} : { image }), ...(Object.keys(env).length > 0 ? { env } : {}) },
    ...(volumes.length > 0 ? { volumes } : {}),
    ...(features.length > 0 ? { features: Object.fromEntries(features.map(([key, enabled]) => [key, enabled ? Object.assign({}, base.features?.[key], { enabled }) : null])) } : {}),
  };
}

export function toCustomSpec(values: AppConfigValues, previous: AppSpec | null): AppSpec {
  const slug = previous?.slug ?? slugify(values.name);
  return {
    version: '0.0.1',
    ...previous,
    schemaVersion: 1,
    slug,
    name: values.name.trim(),
    icon: values.iconUrl.trim(),
    container: { image: values.image.trim(), env: toEnv(values.env) },
    volumes: values.volumes.map((row) => toVolume(row.scope === 'perUser' && !row.hostPath.trim() ? { ...row, hostPath: slug } : row)),
  };
}
