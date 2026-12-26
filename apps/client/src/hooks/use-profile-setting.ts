import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { UserRecord } from '@/lib/types';
import { updateProfile } from '@/mutations/users';
import { useUser } from '@/providers/auth-provider';

// The scope sends the changes one after the other, so the last click wins.
export const PROFILE_SCOPE = { id: 'profile' };

export function useProfileSetting<K extends 'theme' | 'uiStyle' | 'region'>(key: K) {
  const { t } = useTranslation();
  const user = useUser();
  const { mutate, isPending, variables } = useMutation({
    scope: PROFILE_SCOPE,
    mutationFn: (value: UserRecord[K]) => updateProfile(user.id, { [key]: value }),
    onError: () => toast.error(t('auth.edit.saveFailed'), { id: 'profile-error' }),
  });
  const pending = isPending ? variables : null;
  return { value: pending ?? user[key], pending, save: mutate };
}
