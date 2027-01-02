import { IconPlus, IconTemplate } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { ManagementActions } from '@/components/layout/management-toolbar';
import { Button } from '@/components/ui/button';
import { PermissionGuard } from '@/components/permission-guard';
import { useApiKeysContext } from '../context/apikeys-context';

export function ApiKeysPrimaryButtons() {
  const { t } = useTranslation();
  const { openDialog } = useApiKeysContext();

  return (
    <ManagementActions testId='api-key-actions'>
      <PermissionGuard requiredScope='write_api_keys'>
        <Button variant='outline' onClick={() => openDialog('profileTemplates')}>
          <IconTemplate aria-hidden />
          {t('apikeys.profileTemplates.button')}
        </Button>
        <Button onClick={() => openDialog('create')}>
          <IconPlus aria-hidden />
          {t('apikeys.createApiKey')}
        </Button>
      </PermissionGuard>
    </ManagementActions>
  );
}
