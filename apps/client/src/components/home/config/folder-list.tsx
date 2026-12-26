import { useTranslation } from 'react-i18next';
import type { Volume } from '@/lib/types';
import { FolderItem } from './folder-item';
import { FolderPicker } from './folder-picker';
import { useServerPath } from './use-server-path';
import type { VolumeRow } from './volume-rows';

interface Props {
  rows: VolumeRow[];
  fileVolumes: Volume[];
  onChange: (rows: VolumeRow[]) => void;
  labelFor: (row: VolumeRow) => string;
}

// The folders worth a look before installing: those everyone shares.
export function FolderList({ rows, fileVolumes, onChange, labelFor }: Props) {
  const { t } = useTranslation();
  const serverPath = useServerPath();
  const shared = rows.filter((row) => row.scope === 'shared' && !fileVolumes.some(({ id }) => id === row.id));
  if (shared.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t('appConfig.folders.title')}</h3>
      <ul className="flex flex-col divide-y rounded-lg border">
        {shared.map((row) => {
          const name = labelFor(row);
          return <FolderItem key={row.id} name={name} path={serverPath(row)} action={<FolderPicker name={name} value={row.hostPath} onChange={(hostPath) => onChange(rows.map((other) => (other.id === row.id ? { ...row, hostPath } : other)))} />} />;
        })}
      </ul>
    </section>
  );
}
