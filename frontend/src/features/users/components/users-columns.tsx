'use client';

import { ColumnDef } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import LongText from '@/components/long-text';
import { User } from '../data/schema';
import { DataTableRowActions } from './data-table-row-actions';

export const createColumns = (
  t: ReturnType<typeof useTranslation>['t'],
  canReadRoles: boolean,
): ColumnDef<User>[] => {
  const columns: ColumnDef<User>[] = [];
  columns.push(
    {
      accessorKey: 'firstName',
      header: t('users.columns.firstName'),
      cell: ({ row }) => <LongText>{row.getValue('firstName')}</LongText>,
    },
    {
      accessorKey: 'lastName',
      header: t('users.columns.lastName'),
      cell: ({ row }) => <LongText>{row.getValue('lastName')}</LongText>,
    },
    {
      accessorKey: 'email',
      header: t('users.columns.email'),
      cell: ({ row }) => <span className='whitespace-normal [overflow-wrap:anywhere]'>{row.original.email}</span>,
    },
    {
      accessorKey: 'isOwner',
      header: t('users.columns.owner'),
      cell: ({ row }) => {
        const isOwner = row.getValue('isOwner') as boolean;
        return isOwner ? (
          <Badge variant='default'>{t('users.badges.owner')}</Badge>
        ) : (
          <Badge variant='secondary'>{t('users.badges.user')}</Badge>
        );
      },
    }
  );

  if (canReadRoles) {
    columns.push({
      accessorKey: 'roles',
      header: t('users.columns.roles'),
      cell: ({ row }) => {
        const user = row.original;
        const roles = user.roles?.edges?.map((edge) => edge.node);
        if (!roles || roles.length === 0) {
          return <span className='text-muted-foreground'>{t('users.badges.noRoles')}</span>;
        }
        return (
          <div className='flex flex-wrap gap-1'>
            {roles.map((role) => (
              <Badge key={role.id} variant='outline'>
                {role.name}
              </Badge>
            ))}
          </div>
        );
      },
    });
  }

  columns.push(
    {
      accessorKey: 'status',
      header: t('common.columns.status'),
      cell: ({ row }) => {
        const status = row.getValue('status') as string;
        return (
          <Badge variant={status === 'activated' ? 'default' : 'secondary'}>
            {status === 'activated' ? t('users.status.activated') : t('users.status.deactivated')}
          </Badge>
        );
      },
    },
    {
      accessorKey: 'createdAt',
      header: t('common.columns.createdAt'),
      cell: ({ row }) => {
        const date = new Date(row.getValue('createdAt'));
        return date.toLocaleDateString();
      },
    },
    {
      accessorKey: 'updatedAt',
      header: t('common.columns.updatedAt'),
      cell: ({ row }) => {
        const date = new Date(row.getValue('updatedAt'));
        return date.toLocaleDateString();
      },
    },
    {
      id: 'actions',
      header: t('common.columns.actions'),
      cell: ({ row }) => <DataTableRowActions row={row} />,
    }
  );

  return columns;
};
