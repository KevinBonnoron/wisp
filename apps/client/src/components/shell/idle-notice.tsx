import { useLiveQuery } from '@tanstack/react-db';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { sessionsCollection } from '@/collections';
import { useHudPrefs } from '@/lib/hud-prefs';

const SEEN_KEY = 'wisp:idle-notice-dismissed';

const markSeen = () => localStorage.setItem(SEEN_KEY, '1');

export function IdleNotice() {
  const { t } = useTranslation();
  const [prefs] = useHudPrefs();
  const { data: sessions = [] } = useLiveQuery((q) => q.from({ s: sessionsCollection }));
  const isConcerned = !prefs.keepAlive && sessions.some((session) => session.status === 'ready');

  useEffect(() => {
    if (isConcerned && localStorage.getItem(SEEN_KEY) === null) {
      toast.info(t('home.idleNotice'), { id: 'idle-notice', duration: 15_000, onDismiss: markSeen, onAutoClose: markSeen });
    }
  }, [isConcerned, t]);

  return null;
}
