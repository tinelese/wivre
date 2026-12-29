import { useTranslation } from 'react-i18next';
import ContentSection from '../components/content-section';
import { DisplayForm } from './display-form';

export default function SettingsPage() {
  const {t}=useTranslation();
  return <ContentSection title={t('wivre.setting.display')} desc={t('sidebar.menuCustomize.description')}><DisplayForm /></ContentSection>;
}
