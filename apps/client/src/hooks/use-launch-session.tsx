import { useLiveQuery } from '@tanstack/react-db';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { authorizeSession, type CreateSessionPayload, createSession } from '@/clients/sessions.client';
import { sessionsCollection } from '@/collections';
import { ToastAction } from '@/components/atoms/toast-action';
import { savedConnection } from '@/lib/connection';

export type LaunchError = {
  title: string;
  details: string;
};

const TOAST_ID = 'launch-error';
const KNOWN_CODES = ['build_binds', 'pull_image', 'spawn', 'inspect_ip', 'wait_healthy'] as const;

function isKnownCode(code: string): code is (typeof KNOWN_CODES)[number] {
  return (KNOWN_CODES as readonly string[]).includes(code);
}

interface SessionTarget {
  id: string;
  hash?: string;
  from?: string;
}

function launchPage() {
  const path = window.location.pathname;
  return path === '/apps' || path === '/library' ? path.slice(1) : '';
}

export function useLaunchSession() {
  const { t } = useTranslation();
  const [pendingLaunch, setPendingLaunch] = useState<SessionTarget | null>(null);
  const [shownError, setShownError] = useState<LaunchError | null>(null);

  const reportError = useCallback(
    (title: string, details?: string) => {
      toast.error(title, {
        id: TOAST_ID,
        duration: 10_000,
        action: details ? <ToastAction toastId={TOAST_ID} label={t('home.errors.showDetails')} onSelect={() => setShownError({ title, details })} /> : undefined,
      });
    },
    [t],
  );

  const { data: sessions = [] } = useLiveQuery((q) => q.from({ s: sessionsCollection }));
  const pendingSession = pendingLaunch ? sessions.find((s) => s.id === pendingLaunch.id) : null;

  const { mutate: openSession } = useMutation({
    mutationFn: ({ id, hash }: SessionTarget) => authorizeSession(id, hash ? undefined : savedConnection()),
    onMutate: ({ from }) => from ?? launchPage(),
    onSuccess: (_, { id, hash = '' }, from) => {
      window.location.href = `/s/${id}/${from ? `?wispFrom=${from}` : ''}${hash}`;
    },
    onError: (err) => {
      reportError(err.message);
      setPendingLaunch(null);
    },
  });

  useEffect(() => {
    if (!pendingSession || !pendingLaunch) {
      return;
    }

    if (pendingSession.status === 'ready') {
      openSession(pendingLaunch);
      return;
    }

    if (pendingSession.status === 'failed') {
      const code = pendingSession.failureCode;
      reportError(isKnownCode(code) ? t(`home.errors.${code}`) : t('home.failedToStart'), pendingSession.failureReason);
      setPendingLaunch(null);
    }

    if (pendingSession.status === 'stopping' || pendingSession.status === 'stopped') {
      setPendingLaunch(null);
    }
  }, [pendingSession, pendingLaunch, openSession, reportError, t]);

  const mutation = useMutation({
    mutationFn: (payload: CreateSessionPayload) => createSession(payload),
    onMutate: launchPage,
    onSuccess: ({ id, status }, _, from) => {
      if (status === 'ready') {
        openSession({ id, from });
      } else {
        setPendingLaunch({ id, from });
      }
    },
    onError: (err) => reportError(err.message),
  });

  const launchApp = (appId: string) => mutation.mutate({ appId });
  const launchShortcut = (shortcutId: string) => mutation.mutate({ shortcutId });

  const pendingPayload = mutation.isPending || pendingLaunch ? mutation.variables : null;

  return {
    launch: launchApp,
    launchShortcut,
    openSession,
    cancelLaunch: () => setPendingLaunch(null),
    pendingAppId: pendingPayload && 'appId' in pendingPayload ? pendingPayload.appId : null,
    pendingShortcutId: pendingPayload && 'shortcutId' in pendingPayload ? pendingPayload.shortcutId : null,
    shownError,
    closeError: () => setShownError(null),
  };
}
