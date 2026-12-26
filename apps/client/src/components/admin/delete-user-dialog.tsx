import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SubmitErrorBox } from '@/components/atoms/form-utils';
import { displayLabel } from '@/components/auth/user-avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { UserRecord } from '@/lib/types';
import { deleteUser } from '@/mutations/users';

interface Props {
  user: UserRecord | null;
  onClose: () => void;
}

export function DeleteUserDialog({ user, onClose }: Props) {
  const { t } = useTranslation();
  const remove = useMutation({ mutationFn: deleteUser, onSuccess: onClose });

  const close = () => {
    remove.reset();
    onClose();
  };

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        {user ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('admin.users.deleteTitle', { name: displayLabel(user) })}</DialogTitle>
              <DialogDescription>{t('admin.users.deleteDescription')}</DialogDescription>
            </DialogHeader>
            <SubmitErrorBox error={remove.error?.message ?? null} />
            <DialogFooter>
              <Button variant="outline" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(user.id)}>
                {t('admin.users.deleteConfirm')}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
