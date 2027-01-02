import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { useChannels } from '../context/channels-context';
import type { EditorDestination } from './channel-editor-tabs';
import type { Channel } from '../data/schema';
import { useChannelDetails } from '../data/channels';
import { ChannelsActionDialog } from './channels-action-dialog';
import { ChannelsAPIKeyManagementDialog } from './channels-api-key-management-dialog';
import { ChannelsArchiveDialog } from './channels-archive-dialog';
import { ChannelsAvailabilityDialog } from './channels-availability-dialog';
import { ChannelsBulkApplyTemplateDialog } from './channels-bulk-apply-template-dialog';
import { ChannelsBulkArchiveDialog } from './channels-bulk-archive-dialog';
import { ChannelsBulkAutoDisableDialog } from './channels-bulk-auto-disable-dialog';
import { ChannelsBulkClearTemplateDialog } from './channels-bulk-clear-template-dialog';
import { ChannelsBulkManageTagsDialog } from './channels-bulk-manage-tags-dialog';
import { ChannelsBulkDeleteDialog } from './channels-bulk-delete-dialog';
import { ChannelsBulkDisableDialog } from './channels-bulk-disable-dialog';
import { ChannelsBulkEnableDialog } from './channels-bulk-enable-dialog';
import { listenForChannelImport } from '@/lib/channel-import-link';
import { ChannelTransferExportDialog } from './channel-transfer';
import { ChannelsBulkImportDialog } from './channels-bulk-import-dialog';
import { ChannelsBulkOrderingDialog } from './channels-bulk-ordering-dialog';
import { ChannelsBulkTestDialog } from './channels-bulk-test-dialog';
import { ChannelsDeleteDialog } from './channels-delete-dialog';
import { ChannelsDisabledAPIKeysDialog } from './channels-disabled-api-keys-dialog';
import { ChannelsEndpointsDialog } from './channels-endpoints-dialog';
import { ChannelsErrorResolvedDialog } from './channels-error-resolved-dialog';
import { ChannelsModelMappingDialog } from './channels-model-mapping-dialog';
import { ChannelsModelPriceDialog } from './channels-model-price-dialog';
import { ChannelsOverrideDialog } from './channels-override-dialog';
import { ChannelsProxyDialog } from './channels-proxy-dialog';
import { ChannelsRateLimitDialog } from './channels-rate-limit-dialog';
import { ChannelsStatusDialog } from './channels-status-dialog';
import { ChannelsSystemSettingsDialog } from './channels-system-settings-dialog';
import { ChannelsTemplateManagerDialog } from './channels-template-manager-dialog';
import { ChannelsTestDialog } from './channels-test-dialog';
import { ChannelsTestHistoryDrawer } from './channels-test-history-drawer';
import { ChannelsTransformOptionsDialog } from './channels-transform-options-dialog';

export function ChannelsDialogs() {
  const { open, setOpen, currentRow: partialCurrentRow, setCurrentRow, selectedChannels } = useChannels();
  const { t } = useTranslation();
  const { channelPermissions, isOwner } = usePermissions();
  const [incoming, setIncoming] = useState<{ text: string; id: number }>();
  useEffect(() => {
    if (!isOwner) return;
    return listenForChannelImport(text => {
      // Leave an unrelated edit intact. Offer the packet when that dialog closes.
      setIncoming(previous => ({ text, id: (previous?.id ?? 0) + 1 }));
    });
  }, [isOwner]);
  useEffect(() => {
    if (!isOwner) setIncoming(undefined);
  }, [isOwner]);
  const editing = open === 'edit' || open === 'checks' || open === 'duplicate' || open === 'viewModels';
  const keepSnapshot = editing || open === 'keyManagement';
  const denied = !channelPermissions.canWrite && (open === 'edit' || open === 'checks' || open === 'duplicate' || open === 'add' || open === 'keyManagement');
  const [snapshot, setSnapshot] = useState<typeof partialCurrentRow>(null);
  const detailsQuery = useChannelDetails(partialCurrentRow?.id, {
    enabled: Boolean(partialCurrentRow && open && !denied),
  });

  // Create and update mutations omit credentials. Only open the next task
  // after the authorized detail projection has been read back from the server.
  const [refreshing, setRefreshing] = useState(false);
  function openAfterEdit(destination: EditorDestination, channel: Channel) {
    setSnapshot(null);
    if (!channel.credentials && partialCurrentRow?.id === channel.id) {
      setRefreshing(true);
      void detailsQuery.refetch().finally(() => setRefreshing(false));
    }
    setCurrentRow(channel);
    if (open !== destination) setOpen(destination);
  }

  useEffect(() => {
    if (denied) setOpen(null);
  }, [denied, setOpen]);

  // Keep the snapshot stable while editing. An immediate key operation or a
  // background refetch must not unmount the form and discard local changes.
  useEffect(() => {
    if (!keepSnapshot || !partialCurrentRow || denied || refreshing) {
      setSnapshot(null);
    } else if (!detailsQuery.isFetching && !detailsQuery.isError && detailsQuery.data?.id === partialCurrentRow.id) {
      setSnapshot((previous) => previous?.id === partialCurrentRow.id ? previous : detailsQuery.data ?? null);
    }
  }, [keepSnapshot, denied, refreshing, partialCurrentRow, detailsQuery.isFetching, detailsQuery.isError, detailsQuery.data]);

  useEffect(() => {
    if (!refreshing && detailsQuery.data && partialCurrentRow?.id === detailsQuery.data.id && partialCurrentRow !== detailsQuery.data) {
      setCurrentRow(detailsQuery.data);
    }
  }, [refreshing, detailsQuery.data, partialCurrentRow, setCurrentRow]);

  useEffect(() => {
    if (open || !partialCurrentRow) return;
    // Cancel delayed cleanup if a row dialog reopens during its close animation.
    const timeout = setTimeout(() => setCurrentRow(null), 500);
    return () => clearTimeout(timeout);
  }, [open, partialCurrentRow, setCurrentRow]);

  // List rows intentionally contain only fields required by visible columns.
  // Delay row-scoped dialogs until the full snapshot has been loaded so hiding
  // a column never removes data from edit/configuration dialogs.
  if (denied) return null;
  // Keep an open endpoint draft mounted through detail refreshes. Its
  // revision guard can then block stale saves without losing local changes.
  const currentRow = refreshing ? null : open === 'endpoints' && detailsQuery.data?.id === partialCurrentRow?.id
    ? detailsQuery.data : keepSnapshot
    ? (snapshot?.id === partialCurrentRow?.id ? snapshot : null)
    : (partialCurrentRow && (!open || detailsQuery.data === partialCurrentRow) ? partialCurrentRow : null);
  const detailsUnavailable = !!partialCurrentRow && !!open && open !== 'add' && !currentRow && detailsQuery.isError;
  return (
    <>
      <ChannelsSystemSettingsDialog />

      <Dialog open={detailsUnavailable} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <DialogContent data-testid='channel-detail-error'>
          <DialogTitle>{t('channels.editor.detailsUnavailable')}</DialogTitle>
          <DialogDescription>{t('channels.editor.detailsRetry')}</DialogDescription>
          <Button disabled={detailsQuery.isFetching} onClick={() => void detailsQuery.refetch()}>
            {t('channels.editor.reload')}
          </Button>
        </DialogContent>
      </Dialog>

      <ChannelsTemplateManagerDialog open={open === 'templates'} onOpenChange={(isOpen) => setOpen(isOpen ? 'templates' : null)} />

      <ChannelsActionDialog key='channel-add' onOpenSettings={openAfterEdit} open={open === 'add'} onOpenChange={(isOpen) => setOpen(isOpen ? 'add' : null)} />

      <ChannelsBulkArchiveDialog />

      <ChannelsBulkDisableDialog />

      <ChannelsBulkEnableDialog />

      <ChannelsBulkTestDialog />

      <ChannelsBulkDeleteDialog />

      <ChannelsBulkManageTagsDialog />

      <ChannelsBulkApplyTemplateDialog
        open={open === 'bulkApplyTemplate'}
        onOpenChange={(isOpen) => setOpen(isOpen ? 'bulkApplyTemplate' : null)}
        selectedChannels={selectedChannels}
      />

      <ChannelsBulkAutoDisableDialog
        open={open === 'bulkAutoDisable'}
        onOpenChange={(isOpen) => setOpen(isOpen ? 'bulkAutoDisable' : null)}
        selectedChannels={selectedChannels}
      />

      <ChannelsBulkClearTemplateDialog />

      <ChannelsBulkImportDialog key={incoming?.id ?? 0} isOpen={open === 'bulkImport' || (!open && !!incoming)}
        prefill={incoming?.text} onClose={() => { setIncoming(undefined); setOpen(null); }} />
      <ChannelTransferExportDialog isOpen={open === 'exportChannels' || (open === 'exportSelection' && selectedChannels.length > 0)}
        channelIDs={open === 'exportSelection' ? selectedChannels.map(channel => channel.id) : undefined}
        onClose={() => setOpen(null)} />

      <ChannelsBulkOrderingDialog open={open === 'bulkOrdering'} onOpenChange={(isOpen) => setOpen(isOpen ? 'bulkOrdering' : null)} />

      {currentRow && (
        <>
          {editing && (
            <ChannelsActionDialog
              key={open + '-' + currentRow.id}
              open
              onOpenChange={(next) => { if (!next) setOpen(null); }}
              currentRow={open === 'duplicate' ? undefined : currentRow}
              duplicateFromRow={open === 'duplicate' ? currentRow : undefined}
              showModelsPanel={open === 'viewModels'}
              startChecks={open === 'checks'}
              onOpenSettings={openAfterEdit}
            />
          )}

          <ChannelsDeleteDialog
            key={`channel-delete-${currentRow.id}`}
            open={open === 'delete'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          {/* <ChannelsSettingsDialog
            key={`channel-settings-${currentRow.id}`}
            open={open === 'settings'}
            onOpenChange={() => {
              setOpen('settings')
            }}
            currentRow={currentRow}
          /> */}

          <ChannelsModelMappingDialog
            key={`channel-model-mapping-${currentRow.id}`}
            open={open === 'modelMapping'}
            onOpenChange={(isOpen) => {
              if (isOpen) {
                setOpen('modelMapping');
              } else {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsModelPriceDialog />

          <ChannelsOverrideDialog
            key={`channel-overrides-${currentRow.id}`}
            open={open === 'overrides'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsProxyDialog
            key={`channel-proxy-${currentRow.id}`}
            open={open === 'proxy'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsStatusDialog
            key={`channel-status-${currentRow.id}`}
            open={open === 'status'}
            onOpenChange={(isOpen) => {
              if (isOpen) {
                setOpen('status');
              } else {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsArchiveDialog
            key={`channel-archive-${currentRow.id}`}
            open={open === 'archive'}
            onOpenChange={(isOpen) => {
              if (isOpen) {
                setOpen('archive');
              } else {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsTestDialog
            key={`channel-test-${currentRow.id}`}
            open={open === 'test'}
            onOpenChange={(isOpen: boolean) => {
              if (isOpen) {
                setOpen('test');
              } else {
                setOpen(null);
              }
            }}
            channel={currentRow}
          />

          <ChannelsTestHistoryDrawer
            key={`channel-test-history-${currentRow.id}`}
            open={open === 'testHistory'}
            onOpenChange={(isOpen) => {
              if (isOpen) {
                setOpen('testHistory');
              } else {
                setOpen(null);
              }
            }}
            channel={currentRow}
          />

          <ChannelsErrorResolvedDialog
            key={`channel-error-resolved-${currentRow.id}`}
            open={open === 'errorResolved'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
          />

          <ChannelsTransformOptionsDialog
            key={`channel-transform-options-${currentRow.id}`}
            open={open === 'transformOptions'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsRateLimitDialog
            key={`channel-rate-limit-${currentRow.id}`}
            open={open === 'rateLimit'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsEndpointsDialog
            key={`channel-endpoints-${currentRow.id}`}
            open={open === 'endpoints'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            channel={currentRow}
          />

          <ChannelsDisabledAPIKeysDialog
            key={`channel-disabled-api-keys-${currentRow.id}`}
            open={open === 'disabledAPIKeys'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
          />

          <ChannelsAvailabilityDialog
            key={`channel-availability-${currentRow.id}`}
            open={open === 'availability'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
            currentRow={currentRow}
          />

          <ChannelsAPIKeyManagementDialog
            key={`channel-key-management-${currentRow.id}`}
            currentRow={currentRow}
            open={open === 'keyManagement'}
            onOpenChange={(isOpen) => {
              if (!isOpen) {
                setOpen(null);
              }
            }}
          />
        </>
      )}
    </>
  );
}
