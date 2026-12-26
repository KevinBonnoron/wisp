import { useTranslation } from 'react-i18next';
import { RowSeparator } from '@/components/atoms/row-separator';
import { SelectRow } from '@/components/atoms/select-row';
import { ToggleRow } from '@/components/atoms/toggle-row';
import { useDecodableEncoders } from '@/hooks/use-decodable-encoders';
import { useSessionConnection } from '@/hooks/use-session-connection';
import { useWindowSize } from '@/hooks/use-window-size';
import type { ConnectionPreference } from '@/lib/connection';
import { useHudPrefs } from '@/lib/hud-prefs';
import type { SelkiesBridge } from '@/lib/selkies-bridge';
import { VIDEO_QUALITIES, videoMbps } from '@/lib/stream-quality';
import type { VideoQuality } from '@/lib/types';

interface Props {
  bridge?: SelkiesBridge;
  sessionId?: string;
}

const CONNECTIONS: ConnectionPreference[] = ['auto', 'home', 'away'];

const FRAMERATES = [30, 60, 90, 120, 144];

const RESOLUTIONS = ['1280x720', '1600x900', '1920x1080', '2560x1080', '2560x1440', '3440x1440', '3840x2160'];

const INTERFACE_DPIS = [96, 120, 144, 168, 192, 240, 288];

const ENCODER_NAMES: Record<string, string> = {
  h264enc: 'H.264',
  h265enc: 'H.265',
  av1enc: 'AV1',
  vp9enc: 'VP9',
  vp8enc: 'VP8',
  jpeg: 'JPEG',
};

export function VideoTab({ bridge, sessionId }: Props) {
  const { t } = useTranslation();
  const [prefs, update] = useHudPrefs();
  const windowSize = useWindowSize();
  const { connection, changeConnection, isPending } = useSessionConnection(sessionId);
  const isAway = connection?.webrtc ?? false;
  const isDecodable = useDecodableEncoders(isAway);
  const size = prefs.manualResolution ?? windowSize;
  const encoder = bridge?.serverSettings?.encoder;
  const encoders = encoder?.allowed?.filter((value) => !(isAway && value === 'jpeg')) ?? [];
  const activeEncoder = bridge?.stats?.encoderName ?? encoder?.value ?? '';
  const { min = 0, max = Number.POSITIVE_INFINITY } = bridge?.serverSettings?.framerate ?? {};
  const qualityHint = (quality: VideoQuality) => t(`hud.overlay.quality.hints.${quality}`, { mbps: videoMbps(quality, size, prefs.framerate) });

  return (
    <div className="flex flex-col gap-1">
      {connection ? (
        <>
          <SelectRow
            label={t('hud.overlay.connection.label')}
            description={t('hud.overlay.connection.description', { transport: isAway ? 'WebRTC' : 'WebSocket' })}
            value={connection.preference}
            options={CONNECTIONS.map((value) => ({ value, label: t(`hud.overlay.connection.${value}`), description: t(`hud.overlay.connection.hints.${value}`), disabled: isPending }))}
            onChange={(next) => changeConnection(next as ConnectionPreference)}
          />
          <RowSeparator />
        </>
      ) : null}
      <SelectRow
        label={t('hud.overlay.quality.label')}
        description={qualityHint(prefs.videoQuality)}
        value={prefs.videoQuality}
        options={VIDEO_QUALITIES.map((value) => ({ value, label: t(`hud.overlay.quality.levels.${value}`), description: qualityHint(value) }))}
        onChange={(next) => void update({ videoQuality: next as VideoQuality })}
      />
      <SelectRow label={t('hud.overlay.framerate')} value={String(prefs.framerate)} options={FRAMERATES.filter((fps) => fps >= min && fps <= max).map((fps) => ({ value: String(fps), label: String(fps) }))} onChange={(next) => void update({ framerate: Number(next) })} />
      <SelectRow
        label={t('hud.overlay.resolution')}
        description={t('hud.overlay.resolutionDescription')}
        value={prefs.manualResolution ? `${prefs.manualResolution.width}x${prefs.manualResolution.height}` : 'auto'}
        options={[{ value: 'auto', label: t('hud.overlay.resolutionAuto', { ...windowSize }) }, ...RESOLUTIONS.map((value) => ({ value, label: value.replace('x', ' × ') }))]}
        onChange={(next) => {
          const [width, height] = next.split('x').map(Number);
          void update({ manualResolution: next === 'auto' ? null : { width, height } });
        }}
      />
      <SelectRow label={t('hud.overlay.scalingDpi')} description={t('hud.overlay.scalingDpiDescription')} value={String(prefs.scalingDpi)} options={INTERFACE_DPIS.map((dpi) => ({ value: String(dpi), label: `${Math.round((dpi / 96) * 100)} %` }))} onChange={(next) => void update({ scalingDpi: Number(next) })} />
      {bridge && encoders.length > 1 ? (
        <>
          <RowSeparator />
          <SelectRow
            label={t('hud.overlay.encoder')}
            description={t('hud.overlay.encoderDescription')}
            value={activeEncoder}
            options={encoders.map((value) => {
              const label = ENCODER_NAMES[value] ?? value;
              return isDecodable(value) ? { value, label } : { value, label, description: t('hud.overlay.encoderUnsupported'), disabled: true };
            })}
            onChange={(next) => bridge.setEncoder(next)}
          />
        </>
      ) : null}
      <RowSeparator />
      <ToggleRow label={t('hud.overlay.showStats')} description={t('hud.overlay.showStatsDescription')} checked={prefs.showStats} onChange={(next) => void update({ showStats: next })} />
    </div>
  );
}
