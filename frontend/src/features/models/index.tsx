import { instanceKey } from '../../lib/app-path.ts';
import { useState, useMemo, useCallback, useEffect } from 'react';
import { SortingState } from '@tanstack/react-table';
import { IconPlus, IconDownload, IconSettings, IconAlertCircle, IconDots } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/hooks/use-mobile';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounce } from '@/hooks/use-debounce';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { GatewayLink, ManagementActions } from '@/components/layout/management-toolbar';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { PermissionGuard } from '@/components/permission-guard';
import { useOnboardingInfo, useCompleteSystemModelSettingOnboarding } from '@/features/system/data/system';
import { createColumns } from './components/models-columns';
import { ModelsDialogs } from './components/models-dialogs';
import { ModelsTable } from './components/models-table';
import ModelsProvider, { useModels } from './context/models-context';
import { useQueryAllModels } from './data/models';
import { ModelsCatalogStatus } from './components/models-catalog-status';
import { useDevelopersData } from './data/providers';

function ModelsContent() {
  useDevelopersData();
  const mobile = useIsMobile();
  const { t } = useTranslation();
  const { modelPermissions } = usePermissions();
  const [nameFilter, setNameFilter] = useState<string>('');
  const [sorting, setSorting] = useState<SortingState>(() => {
    const stored = localStorage.getItem(instanceKey('models-table-sorting'));
    if (stored) {
      try {
        return JSON.parse(stored);
      } catch {
        return [{ id: 'name', desc: false }];
      }
    }
    return [{ id: 'name', desc: false }];
  });

  useEffect(() => {
    localStorage.setItem(instanceKey('models-table-sorting'), JSON.stringify(sorting));
  }, [sorting]);

  const debouncedNameFilter = useDebounce(nameFilter, 300);

  const whereClause = (() => {
    if (debouncedNameFilter) {
      return {
        or: [{ nameContainsFold: debouncedNameFilter }, { modelIDContainsFold: debouncedNameFilter }],
      };
    }
    return undefined;
  })();

  const { data, isLoading } = useQueryAllModels({
    where: whereClause,
  });

  const handleNameFilterChange = useCallback(
    (filter: string) => {
      setNameFilter(filter);
    },
    [setNameFilter]
  );

  const columns = useMemo(() => createColumns(t, modelPermissions.canWrite), [t, modelPermissions.canWrite]);

  return (
    <ModelsTable
      data={data?.edges?.map((edge) => edge.node) || []}
      columns={columns}
      loading={isLoading}
      totalCount={data?.totalCount}
      searchAction={mobile && <PermissionGuard requiredScope='write_channels'><ModelTools /></PermissionGuard>}
      tools={!mobile && (
        <PermissionGuard requiredScope='write_channels'>
          <>
            <DetectUnassociatedButton />
            <BulkAddButton />
            <SettingsButton />
          </>
        </PermissionGuard>
      )}
      nameFilter={nameFilter}
      sorting={sorting}
      onSortingChange={setSorting}
      onNameFilterChange={handleNameFilterChange}
      canWrite={modelPermissions.canWrite}
    />
  );
}

function CreateButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();

  return (
    <Button onClick={() => setOpen('create')}>
      <IconPlus aria-hidden />
      {t('models.actions.create')}
    </Button>
  );
}

function BulkAddButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();

  return (
    <Button variant='outline' onClick={() => setOpen('batchCreate')}>
      <IconPlus aria-hidden />
      {t('models.actions.bulkAdd')}
    </Button>
  );
}

function CatalogImportButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();
  return (
    <Button variant='outline' onClick={() => setOpen('catalogImport')} data-testid='catalog-import-open'>
      <IconDownload aria-hidden />
      {t('models.import.title')}
    </Button>
  );
}

function SettingsButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();
  const { data } = useOnboardingInfo();
  const complete = useCompleteSystemModelSettingOnboarding();
  const firstVisit = data?.systemModelSetting?.onboarded === false;
  return (
    <Button variant='outline' onClick={() => {
      setOpen('settings');
      if (firstVisit && !complete.isPending) complete.mutate();
    }} data-settings-button>
      <IconSettings aria-hidden />
      {t('models.onboarding.steps.settingsButton.title')}
      {firstVisit && <span aria-hidden className='size-2 rounded-full bg-primary' />}
    </Button>
  );
}

function ModelTools() {
  const { t } = useTranslation();
  const { open } = useModels();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (open) setVisible(false);
  }, [open]);
  return (
    <Popover open={visible} onOpenChange={setVisible}>
      <PopoverTrigger asChild>
        <Button variant='outline' size='icon' data-testid='model-tools' aria-label={t('models.actions.tools')}>
          <IconDots aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align='end' aria-label={t('models.actions.tools')} data-testid='model-tool-panel'
        onCloseAutoFocus={event => { if (open) event.preventDefault(); }}
        className='grid w-fit max-w-[94vw] grid-cols-1 gap-1 rounded-2xl p-2 [&>button]:h-auto [&>button]:min-h-12 [&>button]:justify-start [&>button]:whitespace-normal [&>button]:[overflow-wrap:anywhere]'>
        <DetectUnassociatedButton />
        <BulkAddButton />
        <SettingsButton />
      </PopoverContent>
    </Popover>
  );
}

function DetectUnassociatedButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();

  return (
    <Button variant='outline' onClick={() => setOpen('unassociated')}>
      <IconAlertCircle aria-hidden />
      {t('models.actions.detectUnassociated')}
    </Button>
  );
}

function ActionButtons() {
  const { hasSystemScope } = usePermissions();
  const canImport = hasSystemScope('write_channels');
  return (
    <ManagementActions testId='model-actions'>
      {canImport && <CatalogImportButton />}
      <PermissionGuard requiredScope='write_channels'>
        <CreateButton />
      </PermissionGuard>
    </ManagementActions>
  );
}

export default function ModelsManagement() {
  const { t } = useTranslation();
  const mobile = useIsMobile();

  return (
    <ModelsProvider>
      <PageHeader
        alignActions='start'
        titleAside={<GatewayLink to='/channels' />}
        title={t('wivre.routing')}
        description={mobile ? undefined : t('models.description')}
        metadata={<ModelsCatalogStatus />}
        actions={<ActionButtons />}
        mobileActions
      />

      <Main fixed className='wivre-management'>
        <ModelsContent />
      </Main>
      <ModelsDialogs />
    </ModelsProvider>
  );
}
