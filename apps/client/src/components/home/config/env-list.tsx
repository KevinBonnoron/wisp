import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { type EnvRow, isEnvRowInvalid, isEnvValid, newEnvRow } from './env-rows';

interface Props {
  rows: EnvRow[];
  onChange: (rows: EnvRow[]) => void;
  // Variables the catalog declares: they come back if removed, so only their value changes.
  lockedKeys: string[];
}

export function EnvList({ rows, onChange, lockedKeys }: Props) {
  const { t } = useTranslation();
  const patch = (id: string, next: Partial<EnvRow>) => onChange(rows.map((row) => (row.id === id ? { ...row, ...next } : row)));

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t('appConfig.env.title')}</span>
      {rows.map((row) => {
        const locked = lockedKeys.includes(row.id);
        return (
          <div key={row.id} className="flex items-center gap-2">
            <Input
              value={row.key}
              readOnly={locked}
              onChange={(event) => patch(row.id, { key: event.target.value })}
              aria-label={t('appConfig.env.name')}
              aria-invalid={isEnvRowInvalid(row, rows) || undefined}
              placeholder={t('appConfig.env.name')}
              spellCheck={false}
              className="flex-2 font-mono text-sm read-only:text-muted-foreground"
            />
            <Input value={row.value} onChange={(event) => patch(row.id, { value: event.target.value })} aria-label={t('appConfig.env.value')} placeholder={t('appConfig.env.value')} spellCheck={false} className="flex-3 font-mono text-sm" />
            <Button type="button" variant="ghost" size="icon" disabled={locked} className={locked ? 'invisible' : 'remove-action'} aria-label={t('appConfig.env.remove')} onClick={() => onChange(rows.filter(({ id }) => id !== row.id))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        );
      })}
      {isEnvValid(rows) ? null : <p className="text-xs text-destructive">{t('appConfig.env.invalid')}</p>}
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...rows, newEnvRow()])}>
        <Plus className="h-4 w-4" /> {t('appConfig.env.add')}
      </Button>
    </div>
  );
}
