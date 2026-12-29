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
    <div className='flex flex-1 flex-col overflow-hidden'>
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
    </div>
  );
}

function CreateButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();

  return (
    <Button className='shrink-0' onClick={() => setOpen('create')}>
      <IconPlus className='mr-2 h-4 w-4' />
      {t('models.actions.create')}
    </Button>
  );
}

function BulkAddButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();

  return (
    <Button variant='outline' className='shrink-0' onClick={() => setOpen('batchCreate')}>
      <IconPlus className='mr-2 h-4 w-4' />
      {t('models.actions.bulkAdd')}
    </Button>
  );
}

function CatalogImportButton() {
  const { t } = useTranslation();
  const { setOpen } = useModels();
  return (
    <Button variant='outline' className='shrink-0' onClick={() => setOpen('catalogImport')} data-testid='catalog-import-open'>
      <IconDownload className='mr-2 h-4 w-4' />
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
    <Button variant='outline' className='shrink-0' onClick={() => {
      setOpen('settings');
      if (firstVisit && !complete.isPending) complete.mutate();
    }} data-settings-button>
      <IconSettings className='mr-2 h-4 w-4' />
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
          <IconDots />
        </Button>
      </PopoverTrigger>
      <PopoverContent align='end' aria-label={t('models.actions.tools')} data-testid='model-tool-panel'
        onCloseAutoFocus={event => { if (open) event.preventDefault(); }}
        className='grid w-fit max-w-[94vw] gap-1 rounded-2xl p-2 [&>button]:min-h-12 [&>button]:justify-start'>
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
    <Button variant='outline' className='shrink-0' onClick={() => setOpen('unassociated')}>
      <IconAlertCircle className='mr-2 h-4 w-4' />
      {t('models.actions.detectUnassociated')}
    </Button>
  );
}

function ActionButtons() {
  const { hasSystemScope } = usePermissions();
  const canImport = hasSystemScope('write_channels');
  return (
    <div data-testid='model-actions' className='wivre-channel-actions'>
      {canImport && <CatalogImportButton />}
      <PermissionGuard requiredScope='write_channels'>
        <CreateButton />
      </PermissionGuard>
    </div>
  );
}

export default function ModelsManagement() {
  const { t } = useTranslation();
  const mobile = useIsMobile();

  return (
    <ModelsProvider>
      <PageHeader
        title={t('models.title')}
        description={mobile ? undefined : t('models.description')}
        metadata={<ModelsCatalogStatus />}
        actions={<ActionButtons />}
        mobileActions
      />

      <Main fixed className='[--page-body-min-height:31rem]'>
        <ModelsContent />
      </Main>
      <ModelsDialogs />
    </ModelsProvider>
  );
}
