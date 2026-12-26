import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { ClientResponseError } from 'pocketbase';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { type AppUpgradePreview, previewAppUpgrade, upgradeAppConfig } from '@/clients/apps.client';
import { SubmitErrorBox } from '@/components/atoms/form-utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { moveFocusWithArrows } from '@/lib/arrow-focus';

interface Props {
  appId: string;
  name: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

export function UpgradeAppDialog({ appId, name, triggerRef, onClose }: Props) {
  const { t } = useTranslation();
  const preview = useQuery({
    queryKey: ['app-upgrade', appId],
    queryFn: ({ signal }) => previewAppUpgrade(appId, signal),
    gcTime: 0,
    retry: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const upgrade = useMutation({
    mutationFn: (plan: AppUpgradePreview) => upgradeAppConfig(appId, plan),
    onSuccess: onClose,
    networkMode: 'always',
  });
  const plan = preview.data;
  const error = preview.error ?? upgrade.error;
  const status = error instanceof ClientResponseError ? error.status : null;

  function retry() {
    upgrade.reset();
    void preview.refetch();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !upgrade.isPending && onClose()}>
      <DialogContent
        showCloseButton={!upgrade.isPending}
        onKeyDown={moveFocusWithArrows}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{t('home.upgrade.action')}</DialogTitle>
          <DialogDescription>{t('home.upgrade.description', { name })}</DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4 text-sm" aria-live="polite">
          {preview.isFetching ? (
            <p>{t('home.upgrade.loading')}</p>
          ) : error ? (
            <div role="alert">
              <SubmitErrorBox error={t(status === 409 ? 'home.upgrade.conflict' : status === 400 ? 'home.upgrade.incompatible' : 'home.upgrade.failed')} />
            </div>
          ) : plan ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-lg bg-muted p-4 text-center wrap-anywhere">
              <div>
                <div className="text-xs text-muted-foreground">{t('home.upgrade.current')}</div>
                <strong>{plan.from || t('home.upgrade.legacy')}</strong>
              </div>
              <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
              <div>
                <div className="text-xs text-muted-foreground">{t('home.upgrade.target')}</div>
                <strong>{plan.to}</strong>
              </div>
            </div>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={upgrade.isPending} onClick={onClose}>
            {t('home.upgrade.later')}
          </Button>
          {error ? (
            <Button type="button" disabled={preview.isFetching} onClick={retry}>
              {t('common.retry')}
            </Button>
          ) : (
            <Button type="button" aria-live="polite" disabled={!plan || preview.isFetching || upgrade.isPending} onClick={() => plan && upgrade.mutate(plan)}>
              {t(upgrade.isPending ? 'home.upgrade.pending' : 'home.upgrade.confirm')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
