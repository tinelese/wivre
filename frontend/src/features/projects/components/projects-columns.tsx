'use client';

import { format } from 'date-fns';
import { ColumnDef } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Project } from '../data/schema';
import { DataTableRowActions } from './data-table-row-actions';

export const createColumns = (
  t: ReturnType<typeof useTranslation>['t'],
): ColumnDef<Project>[] => {
  const columns: ColumnDef<Project>[] = [];
  columns.push(
    {
      accessorKey: 'name',
      header: t('common.columns.name'),
      cell: ({ row }) => {
        const name = row.getValue('name') as string;
        return <div className='font-semibold [overflow-wrap:anywhere]'>{name}</div>;
      },
    },
    {
      accessorKey: 'description',
      header: t('common.columns.description'),
      cell: ({ row }) => {
        const description = row.getValue('description') as string;
        return <div className='text-muted-foreground max-w-[32rem] whitespace-normal [overflow-wrap:anywhere]'>{description || '-'}</div>;
      },
    },
    {
      accessorKey: 'status',
      header: t('common.columns.status'),
      cell: ({ row }) => {
        const status = row.getValue('status') as string;
        return <Badge variant={status === 'active' ? 'default' : 'secondary'}>{t(`projects.status.${status}`)}</Badge>;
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
          header: t('common.columns.actions'),
          cell: ({ row }) => <DataTableRowActions row={row} />,
        }
  );

  return columns;
};
