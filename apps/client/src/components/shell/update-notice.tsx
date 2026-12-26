import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ToastAction } from '@/components/atoms/toast-action';
import { useRegisterSW } from 'virtual:pwa-register/react';

const TOAST_ID = 'update';
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export function UpdateNotice() {
  const { t } = useTranslation();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [isReady, setIsReady] = useState(false);
  useRegisterSW({ onRegisteredSW: (_url, registered) => setRegistration(registered) });

  // The plugin's own signal misses pages opened by a forced reload, which no worker controls.
  useEffect(() => {
    if (!registration) {
      return;
    }

    const watch = () => {
      const next = registration.installing;
      if (registration.active && next) {
        next.addEventListener('statechange', () => {
          if (next.state === 'installed') {
            setIsReady(true);
          }
        });
      }
    };
    if (registration.waiting) {
      setIsReady(true);
    }
    watch();
    registration.addEventListener('updatefound', watch);
    return () => registration.removeEventListener('updatefound', watch);
  }, [registration]);

  // The browser only looks for a new version on navigation, which an installed app rarely does.
  useEffect(() => {
    if (!registration) {
      return;
    }

    const check = () => {
      if (document.visibilityState === 'visible') {
        registration.update().catch(() => {});
      }
    };
    const interval = setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
    };
  }, [registration]);

  useEffect(() => {
    if (isReady && registration) {
      toast.info(t('pwa.updateReady'), {
        id: TOAST_ID,
        duration: Number.POSITIVE_INFINITY,
        action: <ToastAction toastId={TOAST_ID} label={t('pwa.update')} onSelect={() => switchTo(registration.waiting)} />,
      });
    }
  }, [isReady, registration, t]);

  return null;
}

function switchTo(waiting: ServiceWorker | null) {
  if (!waiting) {
    window.location.reload();
    return;
  }

  waiting.addEventListener('statechange', () => {
    if (waiting.state === 'activated') {
      window.location.reload();
    }
  });
  waiting.postMessage({ type: 'SKIP_WAITING' });
}
