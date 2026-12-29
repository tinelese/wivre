import { useTranslation } from 'react-i18next';
import ContentSection from '../components/content-section';
import { AppearanceForm } from './appearance-form';

export default function SettingsPage() {
  const {t}=useTranslation();
  return <ContentSection title={t('wivre.setting.appearance')} desc={t('wivre.themeHint')}><AppearanceForm /></ContentSection>;
}
