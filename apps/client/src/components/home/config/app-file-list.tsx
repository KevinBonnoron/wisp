import { FileUp, Loader2, Trash2, Undo2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppFileStatus } from '@/clients/apps.client';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { volumeLabel } from '@/lib/app-spec';
import type { AppFileSpec, AppSpec, Volume } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ConfigSection } from './config-section';
import { FolderItem } from './folder-item';
import { FolderPicker } from './folder-picker';
import type { AppFiles } from './use-app-files';
import { useServerPath } from './use-server-path';
import { toRow, type VolumeRow } from './volume-rows';

interface Props {
  files: AppFiles;
  current?: AppSpec | null;
  rows?: VolumeRow[];
  onChange?: (rows: VolumeRow[]) => void;
}

export function AppFileList({ files, current, rows, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const { base, appId, volumes, status } = files;
  if (!base?.files?.length || !volumes.length) {
    return null;
  }
  if (appId && status.isPending) {
    return <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" aria-label={t('appConfig.files.loading')} />;
  }
  if (status.isError) {
    return (
      <div className="flex items-center justify-between gap-3 text-sm text-destructive">
        {t('appConfig.files.loadFailed')}
        <Button type="button" size="sm" variant="outline" onClick={() => void status.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }

  const slots = base.files;
  return volumes.map((volume) => {
    const shared = volume.scope === 'shared';
    if (shared && !rows) {
      return null;
    }
    const group = slots.filter((slot) => slot.volume === volume.id && (!appId || status.data?.files.some(({ id }) => id === slot.id)));
    if (!group.length) {
      return null;
    }
    const row = rows?.find(({ id }) => id === volume.id);
    const label = volumeLabel(base, row ?? volume, i18n.language);
    const savedPath = current?.volumes?.find(({ id }) => id === volume.id)?.hostPath;
    const changed = !!row && !!savedPath && row.hostPath.trim() !== savedPath;
    const singleFile = group.some((slot) => slot.singleFile);
    return (
      <ConfigSection key={volume.id} title={label} description={t(singleFile ? 'appConfig.files.machineFile' : shared ? 'appConfig.folders.shared' : 'appConfig.files.personal')}>
        {shared && row && rows && onChange ? (
          <SharedFiles name={label} files={files} volume={volume} slots={group} row={row} changed={changed} onChange={(next) => onChange(rows.map((other) => (other.id === volume.id ? next : other)))} />
        ) : (
          <div className="divide-y">
            {group.map((slot) => (
              <FileSlot key={slot.id} slot={slot} files={files} changed={changed} onChange={(value) => files.stage(slot.id, value)} />
            ))}
          </div>
        )}
      </ConfigSection>
    );
  });
}

interface SharedProps {
  name: string;
  files: AppFiles;
  volume: Volume;
  slots: AppFileSpec[];
  row: VolumeRow;
  changed: boolean;
  onChange: (row: VolumeRow) => void;
}

function SharedFiles({ name, files, volume, slots, row, changed, onChange }: SharedProps) {
  const { t } = useTranslation();
  const serverPath = useServerPath();
  const custom = row.hostPath !== volume.hostPath;
  const [source, setSource] = useState(custom ? 'folder' : 'upload');
  const [previous, setPrevious] = useState<VolumeRow | null>(null);

  function switchSource(next: string) {
    if (next === 'folder') {
      for (const slot of slots) {
        if (files.changes.has(slot.id)) {
          files.stage(slot.id, undefined);
        }
      }
      if (previous) {
        onChange(previous);
        setPrevious(null);
      }
    }
    setSource(next);
  }

  function stage(slot: AppFileSpec, value: File | null | undefined) {
    if (value && custom) {
      setPrevious(row);
      onChange(toRow(volume));
    } else if (value === undefined && previous && !slots.some((other) => other.id !== slot.id && files.changes.get(other.id))) {
      onChange(previous);
      setPrevious(null);
    }
    files.stage(slot.id, value);
  }

  return (
    <Tabs value={source} onValueChange={switchSource} activationMode="manual" className="gap-0 pt-3">
      <TabsList aria-label={name} className="mx-4 w-auto">
        <TabsTrigger value="upload">{t('appConfig.files.upload')}</TabsTrigger>
        <TabsTrigger value="folder">{t('appConfig.files.folder')}</TabsTrigger>
      </TabsList>
      <TabsContent value="upload">
        <p className="px-4 pt-3 text-xs text-muted-foreground">
          {t(custom || previous ? 'appConfig.files.switchFolder' : 'appConfig.files.defaultFolder')} <span className="break-all font-mono">{serverPath(toRow(volume))}</span>
        </p>
        <div className="divide-y">
          {slots.map((slot) => (
            <FileSlot key={slot.id} slot={slot} files={files} changed={changed || custom} onChange={(value) => stage(slot, value)} />
          ))}
        </div>
      </TabsContent>
      <TabsContent value="folder">
        <ul>
          <FolderItem name={name} path={serverPath(row)} action={<FolderPicker name={name} value={row.hostPath} onChange={(hostPath) => onChange({ ...toRow(volume), hostPath })} />} />
        </ul>
        <div className="px-4 pb-3 text-xs text-muted-foreground">
          {slots.map((slot) => (
            <p key={slot.id}>
              {slot.singleFile ? slot.path : t('appConfig.files.folderHint', { name: acceptedName(slot) })} · {t(slot.required ? 'appConfig.files.required' : 'appConfig.files.optional')} <Presence status={files.status.data?.files.find(({ id }) => id === slot.id)} changed={changed} />
            </p>
          ))}
        </div>
      </TabsContent>
    </Tabs>
  );
}

function acceptedName(slot: AppFileSpec) {
  const name = slot.path.slice(slot.path.lastIndexOf('/') + 1);
  return !slot.singleFile && name.toLowerCase().endsWith('.bin') ? '*.bin' : name;
}

function Presence({ status, changed }: { status?: AppFileStatus; changed: boolean }) {
  const { t } = useTranslation();
  if (!status || changed) {
    return null;
  }
  if (!status.available) {
    return <span>{t('appConfig.files.unavailable')}</span>;
  }
  if (!status.present) {
    return <span>{t('appConfig.files.missing')}</span>;
  }
  return <span className="text-primary">{t(status.managed ? 'appConfig.files.present' : 'appConfig.files.inFolder')}</span>;
}

interface SlotProps {
  slot: AppFileSpec;
  files: AppFiles;
  changed: boolean;
  onChange: (value: File | null | undefined) => void;
}

function FileSlot({ slot, files, changed, onChange }: SlotProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string>();
  const name = acceptedName(slot);
  const value = files.changes.get(slot.id);
  const status = files.status.data?.files.find(({ id }) => id === slot.id);
  const managed = !changed && status?.managed;
  const size = slot.maxBytes / (1024 * 1024);

  function choose(selected: FileList | null) {
    if (!selected?.length) {
      return;
    }
    const file = selected[0];
    const matches = slot.singleFile ? file.name === name : name === '*.bin' ? file.name.toLowerCase().endsWith('.bin') : file.name.toLowerCase() === name.toLowerCase();
    if (selected.length !== 1 || !matches) {
      setError(t('appConfig.files.invalidName', { name }));
    } else if (!file.size || file.size > slot.maxBytes) {
      setError(t('appConfig.files.invalidSize', { size }));
    } else {
      setError(undefined);
      onChange(file);
    }
  }

  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="break-all font-mono text-sm text-foreground">{name}</span>
        <span className="rounded-full bg-muted px-2 py-0.5">{t(slot.required ? 'appConfig.files.required' : 'appConfig.files.optional')}</span>
        {value === null ? <span className="text-destructive">{t('appConfig.files.deleting')}</span> : value ? <span className="break-all text-primary">{value.name}</span> : <Presence status={status} changed={changed} />}
      </div>
      <div className="flex items-center gap-2">
        <input
          ref={input}
          type="file"
          className="hidden"
          accept={name.slice(name.lastIndexOf('.'))}
          aria-label={name}
          onChange={(event) => {
            choose(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        <button
          type="button"
          className={cn('flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm hover:border-primary/60 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring [&>*]:pointer-events-none', dragging && 'border-primary bg-primary/10')}
          onClick={() => input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            choose(event.dataTransfer.files);
          }}
        >
          <FileUp className="size-4 shrink-0" />
          <span>
            {t(managed || value ? 'appConfig.files.replace' : 'appConfig.files.choose', { name })} <span className="text-xs text-muted-foreground">{t('appConfig.files.max', { size })}</span>
          </span>
        </button>
        {value !== undefined || managed ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className={value === undefined ? 'remove-action' : undefined}
            aria-label={t(value !== undefined ? 'appConfig.files.undo' : 'appConfig.files.remove', { name })}
            onClick={() => {
              setError(undefined);
              onChange(value !== undefined ? undefined : null);
            }}
          >
            {value !== undefined ? <Undo2 /> : <Trash2 />}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
