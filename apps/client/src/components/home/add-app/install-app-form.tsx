import { useForm, useStore } from '@tanstack/react-form';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { CatalogEntry } from '@/clients/catalog.client';
import { DialogActions, SubmitErrorBox } from '@/components/atoms/form-utils';
import { DialogBody } from '@/components/ui/dialog';
import { volumeLabel } from '@/lib/app-spec';
import { createApp } from '@/mutations/apps';
import { isInvalid, specToValues, toOverrides } from '../config/app-config';
import { AppFileList } from '../config/app-file-list';
import { FolderList } from '../config/folder-list';
import { LibraryOptions } from '../config/library-options';
import { useAppFiles } from '../config/use-app-files';

interface Props {
  entry: CatalogEntry;
  onClose: () => void;
}

export function InstallAppForm({ entry, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { spec } = entry;
  const files = useAppFiles(spec);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm({
    defaultValues: specToValues(spec),
    validators: { onChange: ({ value }) => (isInvalid(value, true) ? 'invalid' : undefined) },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        const app = await createApp({ slug: spec.slug, catalogSource: entry.catalogSource, version: spec.version, spec: toOverrides(value, spec) });
        if (files.changes.size) {
          const { name } = spec;
          const id = toast.loading(t('appConfig.files.saving', { name }));
          try {
            await files.save(app.id);
            toast.dismiss(id);
          } catch {
            toast.error(t('appConfig.files.installed', { name }), { id, duration: 10_000 });
          }
        }
        void navigate({ to: '/apps', replace: true });
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : String(err));
      }
    },
  });

  const submitting = useStore(form.store, (state) => state.isSubmitting);

  return (
    <form
      inert={submitting}
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
      className="flex min-h-0 flex-1 flex-col gap-6"
    >
      <DialogBody className="flex flex-col gap-5">
        <form.Field name="volumes">
          {(field) => (
            <>
              <FolderList rows={field.state.value} fileVolumes={files.volumes} onChange={field.handleChange} labelFor={(row) => volumeLabel(spec, row, i18n.language)} />
              <AppFileList files={files} rows={field.state.value} onChange={field.handleChange} />
            </>
          )}
        </form.Field>
        <form.Field name="features">
          {(field) =>
            'shortcuts' in field.state.value ? (
              <div className="-mx-3">
                <LibraryOptions features={field.state.value} onChange={field.handleChange} />
              </div>
            ) : null
          }
        </form.Field>
      </DialogBody>

      <SubmitErrorBox error={submitError} />
      <DialogActions form={form} cancelLabel={t('common.cancel')} submitLabel={t('home.install')} submittingLabel={t('appConfig.installing')} onCancel={onClose} />
    </form>
  );
}
