import { useTranslation } from 'react-i18next';
import AuthLayout from '../auth-layout';
import GatewayAccess from '../components/gateway-access';
import { InitializationForm } from './components/initialization-form';

export default function Initialization() {
  const { t } = useTranslation();

  return (
    <AuthLayout>
      <GatewayAccess title={t('initialization.title')} description={t('initialization.description')} maxWidth='max-w-2xl'>
        <InitializationForm />
      </GatewayAccess>
    </AuthLayout>
  );
}
