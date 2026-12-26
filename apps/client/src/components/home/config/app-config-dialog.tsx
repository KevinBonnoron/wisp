import { useForm, useStore } from '@tanstack/react-form';
import { useNavigate } from '@tanstack/react-router';
import { Plus, RotateCcw } from 'lucide-react';
import { type RefObject, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appsCollection } from '@/collections';
import { AppIcon } from '@/components/atoms/app-icon';
import { SubmitErrorBox } from '@/components/atoms/form-utils';
import { ToggleRow } from '@/components/atoms/toggle-row';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useResolvedApp } from '@/hooks/use-resolved-app';
import { appDescription, volumeLabel } from '@/lib/app-spec';
import { moveFocusWithArrows } from '@/lib/arrow-focus';
import type { AppRecord } from '@/lib/types';
import { createApp, updateApp } from '@/mutations/apps';
import { ImageAutocomplete, isValidImageRef } from '../image-autocomplete';
import { initialValues, isInvalid, isVolumeInvalid, slugify, specToValues, toCustomSpec, toOverrides } from './app-config';
import { AppFileList } from './app-file-list';
import { ConfigField } from './config-field';
import { ConfigSection } from './config-section';
import { EnvList } from './env-list';
import { LibraryOptions } from './library-options';
import { useAppFiles } from './use-app-files';
import { VolumeList } from './volume-list';
import { newVolumeRow } from './volume-rows';

interface Props {
  app?: AppRecord;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export function AppConfigDialog({ app, triggerRef, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [editingVolume, setEditingVolume] = useState<string | null>(null);
  const resolved = useResolvedApp(app);
  const entry = resolved?.catalogEntry;
  const base = entry?.spec;
  const files = useAppFiles(base, app?.id);
  const [resetKey, setResetKey] = useState(0);
  const current = resolved?.spec ?? null;
  const name = current?.name ?? app?.slug ?? '';
  const isOrphan = app && !current;

  const form = useForm({
    defaultValues: initialValues(current, entry),
    validators: { onChange: ({ value }) => (isInvalid(value, base !== undefined) ? 'invalid' : undefined) },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        if (app) {
          await updateApp(app.id, { spec: base ? toOverrides(value, base) : toCustomSpec(value, current) });
          await files.save(app.id);
          onClose();
        } else {
          const spec = toCustomSpec(value, null);
          await createApp({ slug: spec.slug, catalogSource: '', version: spec.version, spec });
          onClose();
          void navigate({ to: '/apps', replace: true });
        }
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : String(err));
      }
    },
  });

  const submitting = useStore(form.store, (state) => state.isSubmitting);

  const imageField = (
    <form.Field name="image" validators={{ onChange: ({ value }) => (isValidImageRef(value) ? undefined : t('appConfig.errors.image')) }}>
      {(field) => (
        <ConfigField id={field.name} label={t('appConfig.image')} hint={t('appConfig.imageHint')} error={field.state.meta.isTouched ? field.state.meta.errors[0] : undefined}>
          <ImageAutocomplete id={field.name} value={field.state.value} onChange={field.handleChange} placeholder="lscr.io/linuxserver/…" className="font-mono text-sm" />
        </ConfigField>
      )}
    </form.Field>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent
        className="gap-5 overflow-hidden sm:w-[calc(100%-2rem)] sm:max-w-3xl sm:overflow-hidden lg:max-w-3xl xl:max-w-3xl"
        onKeyDown={moveFocusWithArrows}
        onOpenAutoFocus={(event) => {
          if (!base && event.target instanceof HTMLElement) {
            event.preventDefault();
            event.target.focus();
          }
        }}
        onEscapeKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement && event.target.ariaExpanded === 'true') {
            event.preventDefault();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <DialogHeader className="shrink-0 flex-row items-center gap-3 pr-8 text-left">
          {current ? <AppIcon src={resolved?.iconUrl} name={name} className="size-10 text-xl" /> : null}
          <div className="min-w-0">
            <DialogTitle className="leading-tight">{app ? t('appConfig.editTitle', { name }) : t('customInstall.title')}</DialogTitle>
            <DialogDescription className="mt-1">{current ? appDescription(current, locale) : t(isOrphan ? 'appConfig.orphan' : 'customInstall.description')}</DialogDescription>
          </div>
        </DialogHeader>

        {isOrphan ? null : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              form.handleSubmit();
            }}
            inert={submitting}
            className="flex min-h-0 flex-1 flex-col gap-4"
          >
            <DialogBody className="-mx-6 flex min-h-0 flex-col gap-6 overflow-y-auto overscroll-contain px-6 pb-1">
              {base ? null : (
                <div className="flex flex-col gap-4 rounded-xl border bg-card p-4">
                  {imageField}
                  <form.Field
                    name="name"
                    validators={{
                      onChange: ({ value }) => {
                        const slug = slugify(value);
                        if (!slug) {
                          return t('customInstall.errors.nameRequired');
                        }

                        if (!app) {
                          for (const installed of appsCollection.values()) {
                            if (installed.slug === slug) {
                              return t('customInstall.errors.slugConflict', { slug });
                            }
                          }
                        }
                        return undefined;
                      },
                    }}
                  >
                    {(field) => (
                      <ConfigField id={field.name} label={t('customInstall.name')} error={field.state.meta.isTouched ? field.state.meta.errors[0] : undefined}>
                        <Input id={field.name} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} onBlur={field.handleBlur} placeholder={t('customInstall.namePlaceholder')} />
                      </ConfigField>
                    )}
                  </form.Field>
                  <form.Field name="iconUrl" validators={{ onChange: ({ value }) => (!value.trim() || /^(https?:\/\/|\/|data:)/.test(value.trim()) ? undefined : t('appConfig.errors.iconUrl')) }}>
                    {(field) => (
                      <ConfigField id={field.name} label={t('appConfig.iconUrl')} error={field.state.meta.isTouched ? field.state.meta.errors[0] : undefined}>
                        <Input id={field.name} value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} onBlur={field.handleBlur} placeholder="https://…" />
                      </ConfigField>
                    )}
                  </form.Field>
                </div>
              )}

              <form.Field name="volumes">
                {(field) => (
                  <ConfigSection
                    title={t('appConfig.folders.title')}
                    description={t('appConfig.folders.description')}
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const row = newVolumeRow();
                          field.handleChange([...field.state.value, row]);
                          setEditingVolume(row.id);
                        }}
                      >
                        <Plus className="h-4 w-4" /> {t('appConfig.folders.add')}
                      </Button>
                    }
                  >
                    <VolumeList
                      rows={field.state.value}
                      fileVolumes={files.volumes}
                      onChange={(rows) => {
                        for (const slot of base?.files ?? []) {
                          if (files.changes.get(slot.id) === null && rows.find(({ id }) => id === slot.volume)?.hostPath !== field.state.value.find(({ id }) => id === slot.volume)?.hostPath) {
                            files.stage(slot.id, undefined);
                          }
                        }
                        field.handleChange(rows);
                      }}
                      editingId={editingVolume}
                      onEdit={setEditingVolume}
                      lockedIds={base?.volumes?.map(({ id }) => id) ?? []}
                      isInvalid={(row) => isVolumeInvalid(row, base !== undefined)}
                      labelFor={(row) => volumeLabel(current, row, locale) || t('appConfig.folders.newFolder')}
                    />
                  </ConfigSection>
                )}
              </form.Field>

              <form.Subscribe selector={(state) => state.values.volumes}>{(rows) => <AppFileList key={resetKey} files={files} current={current} rows={rows} onChange={(next) => form.setFieldValue('volumes', next)} />}</form.Subscribe>

              <form.Field name="features">
                {(field) =>
                  'shortcuts' in field.state.value ? (
                    <ConfigSection title={t('nav.library')}>
                      <div className="p-1">
                        <LibraryOptions features={field.state.value} onChange={field.handleChange} />
                      </div>
                    </ConfigSection>
                  ) : null
                }
              </form.Field>

              <form.Field name="features">
                {(field) =>
                  base && 'bigPicture' in field.state.value ? (
                    <ConfigSection title={t('appConfig.startup')}>
                      <div className="p-1">
                        <ToggleRow label={t('appConfig.bigPicture')} description={t('appConfig.bigPictureHint', { name })} checked={field.state.value.bigPicture} onChange={(bigPicture) => field.handleChange({ ...field.state.value, bigPicture })} />
                      </div>
                    </ConfigSection>
                  ) : null
                }
              </form.Field>

              <ConfigSection title={t('appConfig.container.title')} description={base ? t('appConfig.container.description') : undefined}>
                <div className="flex flex-col gap-5 p-4">
                  {base ? imageField : null}
                  <form.Field name="env">{(field) => <EnvList rows={field.state.value} onChange={field.handleChange} lockedKeys={Object.keys(base?.container.env ?? {})} />}</form.Field>
                </div>
              </ConfigSection>
            </DialogBody>
            <SubmitErrorBox error={submitError} />

            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t pt-4">
              {base ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto max-sm:w-full max-sm:justify-start"
                  onClick={() => {
                    setEditingVolume(null);
                    files.reset();
                    setResetKey((key) => key + 1);
                    form.reset(specToValues(base), { keepDefaultValues: true });
                  }}
                >
                  <RotateCcw className="h-4 w-4" /> {t('appConfig.reset')}
                </Button>
              ) : null}
              <Button type="button" variant="secondary" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <form.Subscribe selector={(state) => [state.canSubmit && (!!app || !!slugify(state.values.name)), state.isSubmitting] as const}>
                {([canSubmit, isSubmitting]) => (
                  <Button type="submit" disabled={!canSubmit || isSubmitting}>
                    {app ? t(isSubmitting ? 'common.saving' : 'common.save') : t(isSubmitting ? 'appConfig.installing' : 'home.install')}
                  </Button>
                )}
              </form.Subscribe>
            </footer>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
