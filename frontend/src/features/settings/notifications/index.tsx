import { useTranslation } from 'react-i18next';
import ContentSection from '../components/content-section';
import { NotificationsForm } from './notifications-form';

export default function SettingsPage() {
  const {t}=useTranslation();
  return <ContentSection title={t('wivre.notify')} desc={t('wivre.notifyHint')}><NotificationsForm /></ContentSection>;
}
