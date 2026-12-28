'use client';

import { useNavigate } from '@tanstack/react-router';
import { Plus, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { useDataStoragesContext } from '../context/data-storages-context';

export function DataStoragesPrimaryButtons() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasSystemScope } = usePermissions();
  const { setIsCreateDialogOpen } = useDataStoragesContext();

  return (
    <div className='flex min-w-0 max-w-full flex-wrap items-center gap-2'>
      {hasSystemScope('read_settings') && <Button variant='outline' onClick={() => navigate({ to: '/system/$section', params: { section: 'operations' }, search: { tab: 'storage' } })}>
        <Settings className='mr-2 h-4 w-4' />
        {t('dataStorages.buttons.openStorageSettings')}
      </Button>}
      {hasSystemScope('write_data_storages') && <Button onClick={() => setIsCreateDialogOpen(true)}>
        <Plus className='mr-2 h-4 w-4' />
        {t('dataStorages.buttons.create')}
      </Button>}
    </div>
  );
}
