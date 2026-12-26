import { Trash2 } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { Volume } from '@/lib/types';
import { ConfigField } from './config-field';
import { FolderItem } from './folder-item';
import { FolderPicker } from './folder-picker';
import { useServerPath } from './use-server-path';
import type { VolumeRow } from './volume-rows';

interface Props {
  rows: VolumeRow[];
  fileVolumes: Volume[];
  onChange: (rows: VolumeRow[]) => void;
  editingId: string | null;
  onEdit: (id: string | null) => void;
  // Volumes the catalog declares: they come back if removed, so they can only be edited.
  lockedIds: string[];
  isInvalid: (row: VolumeRow) => boolean;
  labelFor: (row: VolumeRow) => string;
}

export function VolumeList({ rows, fileVolumes, onChange, editingId, onEdit, lockedIds, isInvalid, labelFor }: Props) {
  const { t } = useTranslation();
  const serverPath = useServerPath();
  if (rows.length === 0) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">{t('appConfig.folders.empty')}</p>;
  }

  return (
    <ul className="flex flex-col divide-y">
      {rows.map((row) => {
        const fileVolume = fileVolumes.find(({ id }) => id === row.id);
        if (fileVolume?.scope === 'shared') {
          return null;
        }
        const name = labelFor(row);
        const editing = editingId === row.id;
        const incomplete = isInvalid(row);
        return (
          <FolderItem
            key={row.id}
            name={name}
            badge={t(row.scope === 'perUser' ? 'appConfig.folders.perUser' : 'appConfig.folders.shared')}
            path={editing ? undefined : serverPath(row)}
            action={
              <Button type="button" variant={editing ? 'secondary' : 'ghost'} size="sm" aria-expanded={editing} aria-label={editing ? undefined : t('appConfig.folders.changeFor', { name })} onClick={() => onEdit(editing ? null : row.id)}>
                {t(editing ? 'appConfig.folders.done' : 'appConfig.folders.change')}
              </Button>
            }
          >
            {editing ? (
              <VolumeEditor
                name={name}
                row={row}
                fileVolume={fileVolume}
                onChange={(next) => onChange(rows.map((other) => (other.id === row.id ? next : other)))}
                onRemove={
                  lockedIds.includes(row.id)
                    ? undefined
                    : () => {
                        onEdit(null);
                        onChange(rows.filter(({ id }) => id !== row.id));
                      }
                }
              />
            ) : null}
            {incomplete ? <p className="text-xs text-destructive">{t('appConfig.folders.incomplete')}</p> : null}
          </FolderItem>
        );
      })}
    </ul>
  );
}

interface EditorProps {
  name: string;
  row: VolumeRow;
  fileVolume?: Volume;
  onChange: (row: VolumeRow) => void;
  onRemove?: () => void;
}

function VolumeEditor({ name, row, fileVolume, onChange, onRemove }: EditorProps) {
  const { t } = useTranslation();
  const id = useId();
  const perUser = row.scope === 'perUser';

  return (
    <div className="flex flex-col gap-5 pb-1 sm:pl-8">
      <ConfigField id={`${id}-scope`} label={t('appConfig.folders.scope')}>
        <Select disabled={!!fileVolume} value={row.scope} onValueChange={(scope) => onChange({ ...row, scope: scope === 'perUser' ? 'perUser' : 'shared' })}>
          <SelectTrigger id={`${id}-scope`} className="w-full sm:w-72" />
          <SelectContent align="start">
            <SelectItem value="shared" description={t('appConfig.folders.sharedDescription')}>
              {t('appConfig.folders.shared')}
            </SelectItem>
            <SelectItem value="perUser" description={t('appConfig.folders.perUserDescription')}>
              {t('appConfig.folders.perUser')}
            </SelectItem>
          </SelectContent>
        </Select>
      </ConfigField>
      <ConfigField id={`${id}-host`} label={t('appConfig.folders.host')} hint={t(perUser ? 'appConfig.folders.perUserHint' : 'appConfig.folders.sharedHint')}>
        <div className="flex items-center gap-2">
          <Input id={`${id}-host`} value={row.hostPath} onChange={(event) => onChange({ ...row, hostPath: event.target.value })} placeholder={perUser ? 'my-app' : '/data/shared/…'} spellCheck={false} className="font-mono text-sm" />
          {perUser ? null : <FolderPicker compact name={name} value={row.hostPath} onChange={(hostPath) => onChange({ ...row, hostPath })} />}
        </div>
      </ConfigField>
      <ConfigField id={`${id}-container`} label={t('appConfig.folders.container')} hint={t('appConfig.folders.containerHint')}>
        <Input disabled={!!fileVolume} id={`${id}-container`} value={row.containerPath} onChange={(event) => onChange({ ...row, containerPath: event.target.value })} placeholder="/config" spellCheck={false} className="font-mono text-sm" />
      </ConfigField>

      {row.subfolders ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('appConfig.folders.subfolders')}</legend>
          {row.subfolders.map((sub) => {
            const updatePath = (hostPath: string) => onChange({ ...row, subfolders: row.subfolders?.map((other) => (other === sub ? { ...sub, hostPath } : other)) });
            const fallback = `${row.hostPath}/${sub.name}`;
            return (
              <div key={sub.name} className="flex items-center gap-2">
                <Label htmlFor={`${id}-${sub.name}`} className="w-24 shrink-0 truncate text-sm font-normal text-muted-foreground sm:w-28">
                  {sub.name}
                </Label>
                <Input id={`${id}-${sub.name}`} value={sub.hostPath} onChange={(event) => updatePath(event.target.value)} placeholder={fallback} spellCheck={false} className="font-mono text-sm" />
                {perUser ? null : <FolderPicker compact name={sub.name} value={sub.hostPath || fallback} onChange={updatePath} />}
              </div>
            );
          })}
        </fieldset>
      ) : (
        <Label className="flex items-center gap-3 text-sm font-normal">
          <Switch checked={row.readOnly} onCheckedChange={(readOnly) => onChange({ ...row, readOnly })} />
          {t('appConfig.folders.readOnly')}
        </Label>
      )}

      {onRemove ? (
        <Button type="button" variant="outline" size="sm" className="remove-action self-start" onClick={onRemove}>
          <Trash2 className="h-4 w-4" /> {t('appConfig.folders.remove')}
        </Button>
      ) : null}
    </div>
  );
}
