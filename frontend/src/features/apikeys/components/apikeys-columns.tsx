import { format } from 'date-fns';
import { ColumnDef, Table, Row } from '@tanstack/react-table';
import { Check, Copy, Eye, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn, extractNumberID, formatUserName } from '@/lib/utils';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTableColumnHeader } from '@/components/data-table-column-header';
import LongText from '@/components/long-text';
import { useApiKeysContext } from '../context/apikeys-context';
import { ApiKey } from '../data/schema';
import { DataTableRowActions } from './data-table-row-actions';

function ApiKeyCell({ apiKey, fullApiKey }: { apiKey: string; fullApiKey: ApiKey }) {
  const { t } = useTranslation();
  const { openDialog } = useApiKeysContext();

  // Keep the masked value compact so the identifying suffix is never clipped by the table cell.
  const maskedKey = apiKey.length > 4 ? `${'•'.repeat(8)}${apiKey.slice(-4)}` : '•'.repeat(apiKey.length);

  const { handleCopy: copyToClipboard, isCopied } = useCopyToClipboard({
    text: apiKey,
    copyMessage: t('apikeys.messages.copied'),
  });

  const handleViewKey = () => {
    openDialog('view', fullApiKey);
  };

  if (!apiKey) {
    return <span className='text-muted-foreground'>{t('apikeys.actions.credentialHidden')}</span>;
  }

  return (
    <div className='wivre-masked-key flex max-w-full items-center gap-1.5'>
      <code className='bg-muted shrink-0 rounded px-2 py-1 font-mono text-sm'>{maskedKey}</code>
      <Button variant='ghost' size='sm' onClick={handleViewKey} className='size-9 flex-shrink-0 p-0' title={t('apikeys.actions.view')}>
        <Eye className='h-3 w-3' />
      </Button>
      <Button variant='ghost' size='sm' onClick={copyToClipboard} className='size-9 flex-shrink-0 p-0' title={t('apikeys.actions.copy')}>
        {isCopied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
      </Button>
    </div>
  );
}

function ActiveProfileCell({ apiKey, canWrite }: { apiKey: ApiKey; canWrite: boolean }) {
  const { t } = useTranslation();
  const { openDialog } = useApiKeysContext();
  const activeProfile = apiKey.profiles?.activeProfile?.trim();
  const activeProfileConfig = apiKey.profiles?.profiles?.find((profile) => profile.name === activeProfile);
  const templateName = activeProfileConfig?.templateName?.trim();
  const canOpenProfiles = canWrite && apiKey.type !== 'service_account';

  if (!canOpenProfiles) {
    return activeProfile ? (
      <div className='min-w-0'>
        <LongText className='max-w-36 font-medium'>{activeProfile}</LongText>
        {templateName && (
          <div className='text-muted-foreground max-w-36 truncate text-xs'>
            {t('apikeys.columns.linkedTemplate', { name: templateName })}
          </div>
        )}
      </div>
    ) : (
      <span className='text-muted-foreground text-sm'>{t('apikeys.columns.noActiveProfile')}</span>
    );
  }

  return (
    <Button
      variant='ghost'
      size='sm'
      className='h-8 max-w-44 justify-start gap-1.5 px-2 font-medium'
      onClick={() => openDialog('profiles', apiKey)}
      title={t('apikeys.columns.activeProfileHint')}
    >
      <Settings className='h-3.5 w-3.5 shrink-0' />
      <span className='min-w-0 text-left'>
        <span className={cn('block truncate', !activeProfile && 'text-muted-foreground')}>
          {activeProfile || t('apikeys.columns.noActiveProfile')}
        </span>
        {templateName && (
          <span className='text-muted-foreground block truncate text-xs font-normal'>
            {t('apikeys.columns.linkedTemplate', { name: templateName })}
          </span>
        )}
      </span>
    </Button>
  );
}

export const createColumns = (
  t: ReturnType<typeof useTranslation>['t'],
  canWrite: boolean = true,
  canViewCreators: boolean = false
): ColumnDef<ApiKey>[] => [
  ...(canWrite
    ? [
        {
          id: 'select',
          header: ({ table }: { table: Table<ApiKey> }) => (
            <Checkbox
              checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
              onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
              aria-label={t('common.columns.selectAll')}
              className='translate-y-[2px]'
            />
          ),
          cell: ({ row }: { row: Row<ApiKey> }) => (
            <Checkbox
              checked={row.getIsSelected()}
              onCheckedChange={(value) => row.toggleSelected(!!value)}
              aria-label={t('common.columns.selectRow')}
              className='translate-y-[2px]'
            />
          ),
          enableSorting: false,
          enableHiding: false,
        },
      ]
    : []),
  {
    accessorKey: 'id',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.id')} />,
    cell: ({ row }) => <div className='font-mono text-xs'>#{extractNumberID(row.getValue('id'))}</div>,
    enableSorting: false,
  },
  {
    accessorKey: 'name',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.name')} />,
    cell: ({ row }) => <LongText className='max-w-36 font-medium'>{row.getValue('name')}</LongText>,
    meta: {
      className: 'md:table-cell',
    },
    filterFn: (row, _id, value) => {
      return String(row.getValue('name')).toLowerCase().includes(String(value).toLowerCase());
    },
    enableHiding: false,
  },
  {
    accessorKey: 'key',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('apikeys.columns.key')} />,
    cell: ({ row }) => <ApiKeyCell apiKey={row.getValue('key')} fullApiKey={row.original} />,
    enableSorting: false,
    meta: {
      className: 'max-w-48',
    },
  },
  ...(canViewCreators
    ? ([
        {
          accessorKey: 'creator',
          header: ({ column }) => <DataTableColumnHeader column={column} title={t('apikeys.columns.creator')} />,
          cell: ({ row }) => {
            const creator = row.original.user;
            const displayName = creator ? formatUserName(creator.firstName, creator.lastName) : t('apikeys.user.deleted');
            return <LongText className='text-muted-foreground max-w-24'>{displayName}</LongText>;
          },
          filterFn: (row, _id, value) => {
            const creator = row.original.user;
            if (!creator) return false;
            return value.includes(creator.id);
          },
          enableSorting: false,
        },
      ] as ColumnDef<ApiKey>[])
    : []),
  {
    accessorKey: 'type',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('apikeys.columns.type')} />,
    cell: ({ row }) => {
      const type = row.getValue('type') as string;
      const typeText =
        {
          user: t('apikeys.type.user'),
          personal: t('apikeys.type.personal'),
          service_account: t('apikeys.type.service_account'),
          noauth: t('apikeys.type.noauth'),
        }[type] || type;

      const typeColor =
        {
          user: 'text-blue-700 dark:text-blue-300',
          personal: 'text-emerald-800 dark:text-emerald-300',
          service_account: 'text-purple-700 dark:text-purple-300',
        }[type] || 'text-muted-foreground';

      return <div className={`text-sm ${typeColor}`}>{typeText}</div>;
    },
    filterFn: (row, _id, value) => {
      return value.includes(row.getValue('type'));
    },
    enableSorting: false,
  },
  {
    accessorKey: 'status',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.status')} />,
    cell: ({ row }) => {
      const status = row.getValue('status') as string;
      const statusText =
        {
          enabled: t('apikeys.status.enabled'),
          disabled: t('apikeys.status.disabled'),
          archived: t('apikeys.status.archived'),
        }[status] || t('apikeys.status.disabled');

      const statusColor =
        {
          enabled: 'text-[var(--wivre-ok)]',
          disabled: 'text-muted-foreground',
          archived: 'text-[var(--wivre-alert)]',
        }[status] || 'text-red-600';

      return <div className={`text-sm ${statusColor}`}>{statusText}</div>;
    },
    filterFn: (row, _id, value) => {
      return value.includes(row.getValue('status'));
    },
    enableSorting: false,
  },
  {
    id: 'activeProfile',
    accessorFn: (row) => row.profiles?.activeProfile || '',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('apikeys.columns.activeProfile')} />,
    cell: ({ row }) => <ActiveProfileCell apiKey={row.original} canWrite={canWrite} />,
    enableSorting: false,
  },
  {
    accessorKey: 'createdAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.createdAt')} />,
    cell: ({ row }) => {
      const date = row.getValue('createdAt') as Date;
      return <div className='text-muted-foreground'>{format(date, 'yyyy-MM-dd HH:mm')}</div>;
    },
  },
  {
    accessorKey: 'updatedAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title={t('common.columns.updatedAt')} />,
    cell: ({ row }) => {
      const date = row.getValue('updatedAt') as Date;
      return <div className='text-muted-foreground'>{format(date, 'yyyy-MM-dd HH:mm')}</div>;
    },
  },
  {
    id: 'actions',
    header: t('common.columns.actions'),
    cell: DataTableRowActions,
  },
];
