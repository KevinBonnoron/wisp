import { isGroupedVolume, type Volume } from '@/lib/types';
import { randomId } from '@/lib/utils';

export interface SubfolderRow {
  name: string;
  mode: 'ro' | 'rw';
  hostPath: string;
  containerPath?: string;
}

export interface VolumeRow {
  id: string;
  scope: 'shared' | 'perUser';
  hostPath: string;
  containerPath: string;
  readOnly: boolean;
  // Set when the volume mounts each of these separately instead of its root.
  subfolders?: SubfolderRow[];
}

export function newVolumeRow(): VolumeRow {
  return { id: randomId(), scope: 'shared', hostPath: '', containerPath: '', readOnly: false };
}

export function isIncomplete({ hostPath, containerPath }: VolumeRow): boolean {
  return !hostPath.trim() || !containerPath.trim();
}

export function toRow(volume: Volume): VolumeRow {
  const { id, scope, hostPath, containerPath } = volume;
  const row = { id, scope, hostPath, containerPath, readOnly: volume.mode === 'ro' };
  return isGroupedVolume(volume) ? { ...row, subfolders: volume.mounts.map((mount) => ({ ...mount, hostPath: mount.hostPath ?? '' })) } : row;
}

export function toVolume({ id, scope, hostPath, containerPath, readOnly, subfolders }: VolumeRow): Volume {
  const base = { id, scope, hostPath: hostPath.trim(), containerPath: containerPath.trim() };
  if (!subfolders) {
    return { ...base, mode: readOnly ? 'ro' : 'rw' };
  }

  return {
    ...base,
    mounts: subfolders.map(({ name, mode, hostPath, containerPath }) => ({ name, mode, ...(hostPath.trim() ? { hostPath: hostPath.trim() } : {}), ...(containerPath ? { containerPath } : {}) })),
  };
}
