import { useMutation } from '@tanstack/react-query';
import { Camera, Loader2 } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PROFILE_SCOPE } from '@/hooks/use-profile-setting';
import { useFocusable } from '@/lib/spatial-nav';
import { updateProfile } from '@/mutations/users';
import { useUser } from '@/providers/auth-provider';
import { UserAvatar } from './user-avatar';

export function AvatarEditor() {
  const { t } = useTranslation();
  const user = useUser();
  const fileInput = useRef<HTMLInputElement>(null);
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey: 'profile-avatar' });
  const { mutate, isPending } = useMutation({
    scope: PROFILE_SCOPE,
    mutationFn: (avatar: File) => updateProfile(user.id, { avatar }),
    onError: () => toast.error(t('auth.avatar.failed'), { id: 'profile-error' }),
  });

  return (
    <div className="w-24 shrink-0">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            mutate(file);
          }
          // Lets the same file be picked again after a failure.
          event.target.value = '';
        }}
      />
      <button
        ref={ref}
        type="button"
        disabled={isPending}
        onClick={() => fileInput.current?.click()}
        aria-label={t('auth.avatar.change')}
        data-focused={focused || undefined}
        className="group relative cursor-pointer rounded-full outline-none ring-sky-400 ring-offset-2 ring-offset-background focus-visible:ring-2 data-[focused=true]:ring-2"
      >
        <UserAvatar user={user} className="h-24 w-24 text-2xl shadow-none" />
        <span className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-secondary text-secondary-foreground transition group-hover:bg-primary group-hover:text-primary-foreground">
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        </span>
      </button>
    </div>
  );
}
