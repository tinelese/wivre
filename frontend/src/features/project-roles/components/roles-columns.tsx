'use client';

import { format } from 'date-fns';
import { ColumnDef } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { Role } from '../data/schema';
import { DataTableRowActions } from './data-table-row-actions';
import { ScopesCell } from './scopes-cell';

export const createColumns = (t: ReturnType<typeof useTranslation>['t']): ColumnDef<Role>[] => {
  const columns: ColumnDef<Role>[] = [];

  columns.push(
    {
      accessorKey: 'name',
      header: t('common.columns.name'),
      cell: ({ row }) => {
        const name = row.getValue('name') as string;
        return <div className='font-medium'>{name}</div>;
      },
    },
    {
      accessorKey: 'scopes',
      header: t('roles.columns.scopes'),
      cell: ({ row }) => {
        const scopes = row.getValue('scopes') as string[];
        return <ScopesCell scopes={scopes} />;
      },
    },
    {
      accessorKey: 'createdAt',
      header: t('common.columns.createdAt'),
      cell: ({ row }) => {
        const date = row.getValue('createdAt') as Date;
        return <div className='text-muted-foreground'>{format(date, 'yyyy-MM-dd HH:mm')}</div>;
      },
    },
    {
      accessorKey: 'updatedAt',
      header: t('common.columns.updatedAt'),
      cell: ({ row }) => {
        const date = row.getValue('updatedAt') as Date;
        return <div className='text-muted-foreground'>{format(date, 'yyyy-MM-dd HH:mm')}</div>;
      },
    },
    {
      id: 'actions',
      cell: ({ row }) => <DataTableRowActions row={row} />,
    }
  );

  return columns;
};
