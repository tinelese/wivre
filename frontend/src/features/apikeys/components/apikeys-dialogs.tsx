import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useApiKeysContext } from '../context/apikeys-context';
import { useApiKey, useUpdateApiKeyProfiles } from '../data/apikeys';
import { type UpdateApiKeyProfilesInput } from '../data/schema';
import { ApiKeysArchiveDialog } from './apikeys-archive-dialog';
import { ApiKeysBulkArchiveDialog } from './apikeys-bulk-archive-dialog';
import { ApiKeysBulkDisableDialog } from './apikeys-bulk-disable-dialog';
import { ApiKeysBulkEnableDialog } from './apikeys-bulk-enable-dialog';
import { ApiKeysCreateDialog } from './apikeys-create-dialog';
import { ApiKeysEditDialog } from './apikeys-edit-dialog';
import { ApiKeysProfileTemplatesDialog } from './apikeys-profile-templates-dialog';
import { ApiKeyProfilesDialog } from './apikeys-profiles-dialog';
// import { ApiKeysDeleteDialog } from './apikeys-delete-dialog'
import { ApiKeysRotateDialog } from './apikeys-rotate-dialog';
import { ApiKeysStatusDialog } from './apikeys-status-dialog';
import { ApiKeysViewDialog } from './apikeys-view-dialog';

export function ApiKeysDialogs() {
  return (
    <>
      <ApiKeysCreateDialog />
      <ApiKeysEditDialog />
      {/* <ApiKeysDeleteDialog /> */}
      <ApiKeysStatusDialog />
      <ApiKeysViewDialog />
      <ApiKeysArchiveDialog />
      <ApiKeysProfilesDialogWrapper />
      <ApiKeysProfileTemplatesDialogWrapper />
      <ApiKeysBulkDisableDialog />
      <ApiKeysBulkArchiveDialog />
      <ApiKeysBulkEnableDialog />
      <ApiKeysRotateDialog />
    </>
  );
}

function ApiKeysProfilesDialogWrapper() {
  const { isDialogOpen, closeDialog, selectedApiKey } = useApiKeysContext();
  const { t } = useTranslation();
  const updateProfilesMutation = useUpdateApiKeyProfiles();
  const keyID = isDialogOpen.profiles ? selectedApiKey?.id : undefined;
  const { data: apiKeyDetail, isError, refetch } = useApiKey(keyID ?? '');

  // List rows only contain profile names. A missing detail response must
  // never become an editable empty profile list that can replace real routes.
  if (isDialogOpen.profiles && !apiKeyDetail) {
    return (
      <Dialog open onOpenChange={(open) => !open && closeDialog('profiles')}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('apikeys.profiles.title')}</DialogTitle>
            <DialogDescription role={isError ? 'alert' : 'status'}>
              {t(isError ? 'common.errors.loadFailed' : 'common.loading')}
            </DialogDescription>
          </DialogHeader>
          {isError && (
            <Button type='button' variant='outline' onClick={() => void refetch()}>
              {t('common.buttons.retry')}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    );
  }

  const handleSubmit = (data: UpdateApiKeyProfilesInput) => {
    if (!keyID || apiKeyDetail?.id !== keyID || updateProfilesMutation.isPending) return;

    updateProfilesMutation.mutate(
      { id: keyID, input: data },
      {
        onSuccess: () => {
          closeDialog('profiles');
        },
      }
    );
  };

  return (
    <ApiKeyProfilesDialog
      open={isDialogOpen.profiles}
      onOpenChange={(open) => !open && closeDialog('profiles')}
      onSubmit={handleSubmit}
      loading={updateProfilesMutation.isPending}
      initialData={
        apiKeyDetail?.profiles
          ? {
              activeProfile: apiKeyDetail.profiles.activeProfile || apiKeyDetail.profiles.profiles?.[0]?.name || 'Default',
              profiles: apiKeyDetail.profiles.profiles || [],
            }
          : undefined
      }
    />
  );
}

function ApiKeysProfileTemplatesDialogWrapper() {
  const { isDialogOpen, closeDialog } = useApiKeysContext();

  return (
    <ApiKeysProfileTemplatesDialog open={isDialogOpen.profileTemplates} onOpenChange={(open) => !open && closeDialog('profileTemplates')} />
  );
}
