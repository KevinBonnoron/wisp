import { useMutation } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { SubmitErrorBox } from '@/components/atoms/form-utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { moveFocusWithArrows } from '@/lib/arrow-focus';
import type { AppSpec } from '@/lib/types';
import { AppFileList } from './app-file-list';
import { useAppFiles } from './use-app-files';

interface Props {
  appId: string;
  base: AppSpec;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export function hasProfileFiles(base?: AppSpec) {
  return base?.files?.some((slot) => base.volumes?.some((volume) => volume.id === slot.volume && volume.scope === 'perUser'));
}

export function ProfileFilesDialog({ appId, base, triggerRef, onClose }: Props) {
  const { t } = useTranslation();
  const files = useAppFiles(base, appId);
  const save = useMutation({ mutationFn: () => files.save(appId), onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent
        onKeyDown={moveFocusWithArrows}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{t('appConfig.files.menu')}</DialogTitle>
          <DialogDescription>{base.name}</DialogDescription>
        </DialogHeader>
        <DialogBody inert={save.isPending} className="flex flex-col gap-5">
          <AppFileList files={files} />
        </DialogBody>
        <SubmitErrorBox error={save.error?.message ?? null} />
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="button" disabled={save.isPending || !files.changes.size} onClick={() => save.mutate()}>
            {t(save.isPending ? 'common.saving' : 'common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
