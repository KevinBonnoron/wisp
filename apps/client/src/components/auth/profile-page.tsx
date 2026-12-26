import { useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SegmentedRow } from '@/components/atoms/segmented-row';
import { useProfileSetting } from '@/hooks/use-profile-setting';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/lib/i18n';
import { useGamepadPage } from '@/lib/spatial-nav';
import { DEFAULT_REGION, DEFAULT_UI_STYLE, type Region } from '@/lib/types';
import { useThemePreview } from '@/providers/theme-accent';
import { ProfileIdentity } from './profile-identity';
import { StylePicker } from './style-picker';
import { ThemePicker } from './theme-picker';

const REGIONS: Region[] = ['eu', 'us', 'jp', 'wor'];

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const style = useProfileSetting('uiStyle');
  const theme = useProfileSetting('theme');
  const region = useProfileSetting('region');
  const setPreview = useThemePreview();
  const activeStyle = style.value || DEFAULT_UI_STYLE;
  const [initialFocusKey] = useState(`style-${activeStyle}`);
  useGamepadPage({ initialFocusKey });

  useLayoutEffect(() => {
    setPreview({ theme: theme.pending, uiStyle: style.pending });
    return () => setPreview(null);
  }, [theme.pending, style.pending, setPreview]);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <ProfileIdentity />

      <StylePicker value={activeStyle} onChange={style.save} />

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t('auth.edit.theme')}</h2>
        <ThemePicker label={t('auth.edit.theme')} value={theme.value} onChange={theme.save} />
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">{t('auth.edit.preferences')}</h2>
        <SegmentedRow focusKey="language" label={t('language.label')} value={(i18n.resolvedLanguage ?? i18n.language) as SupportedLanguage} options={SUPPORTED_LANGUAGES.map((value) => ({ value, label: t(`language.${value}`) }))} onChange={(next) => void i18n.changeLanguage(next)} />
        <SegmentedRow focusKey="region" label={t('auth.edit.region')} value={region.value || DEFAULT_REGION} options={REGIONS.map((value) => ({ value, label: t(`auth.edit.regions.${value}`) }))} onChange={region.save} />
      </section>
    </div>
  );
}
