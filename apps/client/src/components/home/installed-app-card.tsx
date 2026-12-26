import { ArrowUp, Download, Files, MonitorPlay, Pencil, Play, Square } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { stopSession } from '@/clients/sessions.client';
import { useAppUpdate } from '@/hooks/use-app-update';
import type { ResolvedApp } from '@/hooks/use-resolved-app';
import { useFocusable } from '@/lib/spatial-nav';
import type { SessionRecord, SessionStatus } from '@/lib/types';
import { usePullProgress } from '@/lib/use-pull-progress';
import { useLaunch } from '@/providers/launch-provider';
import { AppActionItem } from './app-action-item';
import { AppActionMenu } from './app-action-menu';
import { AppTile } from './app-tile';
import { AppConfigDialog } from './config/app-config-dialog';
import { hasProfileFiles, ProfileFilesDialog } from './config/profile-files-dialog';
import { FocusableIconButton } from './focusable-icon-button';
import { RemoveAppDialog, RemoveAppMenuItem } from './remove-app-action';
import { SessionLogsDialog, SessionLogsMenuItem } from './session-logs-action';
import { StopSessionDialog, StopSessionMenuItem } from './stop-session-action';
import { resumeSession, TakeoverDialog } from './takeover-action';
import { UpgradeAppDialog } from './upgrade-app-dialog';

interface Props {
  resolved: ResolvedApp;
  session?: SessionRecord;
  isAdmin: boolean;
}

export function InstalledAppCard({ resolved, session, isAdmin }: Props) {
  const { t } = useTranslation();
  const { record: app, spec } = resolved;
  const name = spec?.name ?? app.slug;
  const { launch, openSession, cancelLaunch, pendingAppId } = useLaunch();
  const pullProgress = usePullProgress(session?.status === 'starting' ? session.id : null);
  // The session record only exists once the launch request returns.
  const status: SessionStatus | undefined = session?.status ?? (pendingAppId === app.id ? 'starting' : undefined);
  const { trigger: triggerUpdate, isUpdating, progress: updateProgress } = useAppUpdate(app);
  const updateAvailable = app.state?.imageStatus === 'outdated' || app.state?.imageStatus === 'not_pulled';
  const disabled = status === 'stopping' || isUpdating;

  const focusKey = `app-${app.id}`;
  const { ref, focused } = useFocusable<HTMLButtonElement>({ focusKey });
  const [menuOpen, setMenuOpen] = useState(false);
  const [takeoverOpen, setTakeoverOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const upgradeVersion = isAdmin && !status && !isUpdating ? resolved.upgradeVersion : undefined;
  const base = resolved.catalogEntry?.spec;
  const personalFiles = !isAdmin && hasProfileFiles(base);

  const resume = session ? () => resumeSession(session, openSession, () => setTakeoverOpen(true)) : undefined;

  const handleClick = () => {
    if (session?.status === 'ready') {
      resume?.();
    } else if (status === 'starting') {
      setMenuOpen(true);
    } else {
      launch(app.id);
    }
  };

  return (
    <>
      <AppActionMenu
        title={name}
        focusKey={focusKey}
        focused={focused}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        disabled={disabled}
        tile={
          <>
            <AppTile
              ref={ref}
              data-focused={focused || undefined}
              disabled={disabled}
              onClick={handleClick}
              name={name}
              iconUrl={resolved.iconUrl}
              category={spec?.category}
              sessionStatus={status}
              pullProgress={pullProgress}
              isUpdating={isUpdating}
              updateProgress={updateProgress}
              updateAvailable={isAdmin && updateAvailable}
            />
            {upgradeVersion ? (
              <FocusableIconButton
                type="button"
                focusKey={`${focusKey}-upgrade`}
                label={t('home.upgrade.shortcut', { name, version: upgradeVersion })}
                variant="ghost"
                className="absolute top-2 left-2 size-7 rounded-full bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary dark:hover:bg-primary/20 pointer-coarse:size-9"
                onClick={() => setUpgradeOpen(true)}
              >
                <ArrowUp className="size-4" strokeWidth={2.5} />
              </FocusableIconButton>
            ) : null}
          </>
        }
      >
        {session?.status === 'ready' && resume ? (
          <>
            <AppActionItem icon={<MonitorPlay />} label={t('home.open')} onSelect={resume} />
            <SessionLogsMenuItem onSelect={() => setLogsOpen(true)} />
            <StopSessionMenuItem onSelect={() => setStopOpen(true)} />
          </>
        ) : session?.status === 'starting' ? (
          <AppActionItem
            icon={<Square />}
            label={t('home.cancel')}
            destructive
            onSelect={() => {
              cancelLaunch();
              void stopSession(session.id);
            }}
          />
        ) : (
          <>
            <AppActionItem icon={<Play />} label={t('home.start')} onSelect={() => launch(app.id)} />
            {isAdmin && updateAvailable ? <AppActionItem icon={<Download />} label={t('home.update')} onSelect={triggerUpdate} /> : null}
            {upgradeVersion ? <AppActionItem icon={<ArrowUp />} label={t('home.upgrade.action')} onSelect={() => setUpgradeOpen(true)} /> : null}
            {isAdmin ? <AppActionItem icon={<Pencil />} label={t('customInstall.edit')} onSelect={() => setEditing(true)} /> : null}
            {personalFiles ? <AppActionItem icon={<Files />} label={t('appConfig.files.menu')} onSelect={() => setEditing(true)} /> : null}
            {isAdmin ? <RemoveAppMenuItem onSelect={() => setRemoveOpen(true)} /> : null}
          </>
        )}
      </AppActionMenu>
      {session ? (
        <>
          <TakeoverDialog sessionId={session.id} appName={name} open={takeoverOpen} onOpenChange={setTakeoverOpen} />
          <SessionLogsDialog sessionId={session.id} appName={name} open={logsOpen} onOpenChange={setLogsOpen} />
          <StopSessionDialog sessionId={session.id} appName={name} open={stopOpen} onOpenChange={setStopOpen} />
        </>
      ) : null}
      {isAdmin && upgradeOpen ? <UpgradeAppDialog appId={app.id} name={name} onClose={() => setUpgradeOpen(false)} triggerRef={ref} /> : null}
      {isAdmin && editing ? <AppConfigDialog app={app} onClose={() => setEditing(false)} triggerRef={ref} /> : null}
      {personalFiles && editing && base ? <ProfileFilesDialog appId={app.id} base={base} onClose={() => setEditing(false)} triggerRef={ref} /> : null}
      {isAdmin ? <RemoveAppDialog appId={app.id} appName={name} open={removeOpen} onOpenChange={setRemoveOpen} /> : null}
    </>
  );
}
