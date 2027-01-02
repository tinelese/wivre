import { type Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3, GripVertical, Palette } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface DataTableViewOptionsProps<TData> {
  table: Table<TData>;
  getColumnLabel: (id: string) => string;
  onReorder: () => void;
  onMetricColors: () => void;
}

export function DataTableViewOptions<TData>({ table, getColumnLabel, onReorder, onMetricColors }: DataTableViewOptionsProps<TData>) {
  const { t } = useTranslation();
  const columns = table.getAllLeafColumns();
  const sorting = table.getState().sorting;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type='button'
          variant='outline'
          size='icon'
          data-testid='request-columns'
          aria-label={t('common.toggleColumns')}
          title={t('common.toggleColumns')}
        >
          <Columns3 aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='request-log-options w-56'>
        <DropdownMenuItem onSelect={onReorder}>
          <GripVertical aria-hidden />{t('common.reorderColumns')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onMetricColors}>
          <Palette aria-hidden />{t('requests.metricColors.open')}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ArrowUpDown aria-hidden />{t('requests.list.order')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className='request-log-options max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto'>
            {columns.filter((column) => column.getIsVisible() && column.getCanSort()).map((column) => {
              const direction = column.getIsSorted();
              return (
                <DropdownMenuItem key={column.id} onSelect={() => column.toggleSorting()}>
                  {direction === 'asc' ? <ArrowUp aria-hidden /> : direction === 'desc' ? <ArrowDown aria-hidden /> : <ArrowUpDown aria-hidden />}
                  {getColumnLabel(column.id)}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!sorting.length} onSelect={() => table.resetSorting()}>
              {t('common.filters.reset')}
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('common.toggleColumns')}</DropdownMenuLabel>
        {columns.filter((column) => column.getCanHide()).map((column) => (
          <DropdownMenuCheckboxItem
            key={column.id}
            checked={column.getIsVisible()}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(value) => {
              if (!value && column.getIsSorted()) column.clearSorting();
              column.toggleVisibility(!!value);
            }}
          >
            {getColumnLabel(column.id)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
