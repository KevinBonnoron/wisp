import { useLiveQuery } from '@tanstack/react-db';
import { useForm } from '@tanstack/react-form';
import { AlertTriangle, ExternalLink, Loader2, Lock, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CatalogSourceInfo } from '@/clients/catalog.client';
import { catalogSourcesCollection } from '@/collections';
import { FieldError, SubmitErrorBox } from '@/components/atoms/form-utils';
import { Button } from '@/components/ui/button';
import { DialogBody } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useCatalogSources } from '@/hooks/use-catalog';
import { fieldErrorCode, isBadRequest, refused } from '@/lib/form-errors';
import { pb } from '@/lib/pb';
import type { CatalogSourceRecord } from '@/lib/types';
import { cn } from '@/lib/utils';

const BUILTIN_NAME = 'Wisp Official';
const BUILTIN_URL = 'https://github.com/KevinBonnoron/wisp';
const BUILTIN_ID = 'builtin';

export function Repositories() {
  const { t } = useTranslation();
  const { data: sources = [] } = useLiveQuery((q) => q.from({ s: catalogSourcesCollection }));
  const { data: meta = [] } = useCatalogSources();
  const metaById = new Map(meta.map((m) => [m.id, m]));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: { url: '', name: '' },
    validators: { onChange: ({ value }) => (value.url.trim() && value.name.trim() ? undefined : 'incomplete') },
    onSubmit: async ({ value, formApi }) => {
      setSubmitError(null);
      try {
        await pb.collection<CatalogSourceRecord>('catalog_sources').create({ url: value.url.trim(), name: value.name.trim(), enabled: true });
        formApi.reset();
      } catch (err) {
        if (isBadRequest(err)) {
          formApi.setFieldMeta('url', refused(t(fieldErrorCode(err, 'url') === 'validation_not_unique' ? 'repositories.errors.alreadyAdded' : 'repositories.errors.notFound')));
        } else {
          setSubmitError(t('repositories.errors.addFailed'));
        }
      }
    },
  });

  async function handleToggle(s: CatalogSourceRecord, enabled: boolean) {
    setBusyId(s.id);
    try {
      await pb.collection<CatalogSourceRecord>('catalog_sources').update(s.id, { enabled });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DialogBody className="space-y-4">
      <ul className="space-y-1">
        <RepositoryRow name={BUILTIN_NAME} url={BUILTIN_URL} info={metaById.get(BUILTIN_ID)} locked />
        {sources.map((s) => (
          <RepositoryRow
            key={s.id}
            name={s.name}
            url={s.url}
            info={metaById.get(s.id)}
            enabled={s.enabled}
            onToggle={(checked) => handleToggle(s, checked)}
            onDelete={() => catalogSourcesCollection.delete(s.id)}
            busy={busyId === s.id}
            toggleAriaLabel={t(s.enabled ? 'repositories.disableAria' : 'repositories.enableAria', { name: s.name })}
            removeAriaLabel={t('repositories.removeAria', { name: s.name })}
          />
        ))}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
        className="space-y-3 border-t pt-4"
      >
        <form.Field name="url" validators={{ onChange: ({ value }) => (!value.trim() || value.trim().startsWith('https://') ? undefined : t('repositories.errors.url')) }}>
          {(field) => (
            <div className="space-y-1.5">
              <Label htmlFor="source-url">{t('repositories.urlLabel')}</Label>
              <Input id="source-url" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} placeholder="https://github.com/owner/repo" spellCheck={false} autoComplete="off" />
              <FieldError field={field} />
            </div>
          )}
        </form.Field>
        <form.Field name="name">
          {(field) => (
            <div className="space-y-1.5">
              <Label htmlFor="source-name">{t('repositories.nameLabel')}</Label>
              <Input id="source-name" value={field.state.value} onChange={(e) => field.handleChange(e.target.value)} onBlur={field.handleBlur} placeholder={t('repositories.namePlaceholder')} />
            </div>
          )}
        </form.Field>
        <SubmitErrorBox error={submitError} />
        <form.Subscribe selector={(s) => [s.canSubmit && !s.isPristine, s.isSubmitting] as const}>
          {([canSubmit, isSubmitting]) => (
            <Button type="submit" disabled={!canSubmit || isSubmitting} className="w-full">
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {isSubmitting ? t('repositories.adding') : t('repositories.add')}
            </Button>
          )}
        </form.Subscribe>
      </form>
    </DialogBody>
  );
}

interface RepositoryRowProps {
  name: string;
  url: string;
  info?: CatalogSourceInfo;
  locked?: boolean;
  enabled?: boolean;
  busy?: boolean;
  onToggle?: (enabled: boolean) => void;
  onDelete?: () => void;
  toggleAriaLabel?: string;
  removeAriaLabel?: string;
}

function RepositoryRow({ name, url, info, locked = false, enabled = true, busy = false, onToggle, onDelete, toggleAriaLabel, removeAriaLabel }: RepositoryRowProps) {
  const { t } = useTranslation();
  const dimmed = !locked && !enabled;
  const upstreamName = info?.manifestName?.trim();
  const description = info?.description?.trim();
  const homepage = info?.homepage?.trim();
  const fetchError = info?.fetchError?.trim();
  const appsCount = info?.apps?.length ?? 0;

  return (
    <li className={cn('flex flex-col gap-2 rounded-md border bg-card/40 px-3 py-2 text-sm', dimmed && 'opacity-60')}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="truncate">{upstreamName || name}</span>
            {locked ? <Lock className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
            {fetchError ? <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" /> : null}
          </div>
          <div className="truncate text-xs text-muted-foreground">{url}</div>
          {description ? <p className="mt-1 text-xs text-muted-foreground/80">{description}</p> : null}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground/70">
            {homepage ? (
              <a href={homepage} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
                <ExternalLink className="h-3 w-3" />
                {t('repositories.homepage')}
              </a>
            ) : null}
            {appsCount > 0 ? <span>{t('repositories.appsCount', { count: appsCount })}</span> : null}
            {fetchError ? <span className="text-destructive">{fetchError}</span> : null}
          </div>
        </div>
        {!locked ? (
          <>
            <Switch checked={enabled} disabled={busy} onCheckedChange={(checked) => onToggle?.(checked)} aria-label={toggleAriaLabel} />
            <Button type="button" variant="ghost" size="icon" className="remove-action" onClick={onDelete} aria-label={removeAriaLabel} title={removeAriaLabel}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}
