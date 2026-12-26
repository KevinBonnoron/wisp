import { useTranslation } from 'react-i18next';
import { ToggleRow } from '@/components/atoms/toggle-row';
import type { AppConfigValues } from './app-config';

interface Props {
  features: AppConfigValues['features'];
  onChange: (features: AppConfigValues['features']) => void;
}

export function LibraryOptions({ features, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <>
      <ToggleRow label={t('appConfig.shortcuts')} description={t('appConfig.shortcutsHint')} checked={features.shortcuts} onChange={(shortcuts) => onChange({ ...features, shortcuts })} />
      {'mods' in features ? <ToggleRow label={t('appConfig.mods')} description={t('appConfig.modsHint')} checked={features.mods && features.shortcuts} disabled={!features.shortcuts} onChange={(mods) => onChange({ ...features, mods })} /> : null}
    </>
  );
}
