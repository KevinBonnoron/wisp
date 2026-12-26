import { useFocusable } from '@/lib/spatial-nav';
import type { UserRecord } from '@/lib/types';
import { cn } from '@/lib/utils';
import { displayLabel, UserAvatar } from './user-avatar';

interface Props {
  user: UserRecord;
  onClick: () => void;
}

export function UserTile({ user, onClick }: Props) {
  const label = displayLabel(user);
  const { ref: focusRef, focused } = useFocusable<HTMLButtonElement>({ focusKey: `login-user-${user.id}` });

  return (
    <button
      ref={focusRef}
      type="button"
      onClick={onClick}
      data-focused={focused || undefined}
      className={cn('group flex flex-col items-center gap-3 rounded-2xl p-6 transition', 'hover:scale-[1.04] focus-visible:scale-[1.04] focus-visible:outline-none', 'data-[focused=true]:scale-[1.04] data-[focused=true]:outline-none')}
    >
      <div className="rounded-full border-4 border-solid border-transparent transition group-data-[focused=true]:border-sky-400">
        <UserAvatar user={user} className="h-32 w-32 text-3xl" />
      </div>
      <span className="text-xl font-medium text-foreground">{label}</span>
    </button>
  );
}
