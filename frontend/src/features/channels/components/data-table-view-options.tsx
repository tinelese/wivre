import { useId } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Column, Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Columns3, GripVertical, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { channelColumnOrder, channelOptionalFields } from './channel-list-layout';

interface ColumnItemProps<T> {
  column: Column<T>;
  move: (from: string, to: string) => void;
  before?: string;
  after?: string;
}

function ColumnItem<T>({ column, before, after, move }: ColumnItemProps<T>) {
  const { t } = useTranslation();
  const control = useId();
  const { id } = column;
  const label = t(id === 'createdAt' ? 'common.columns.createdAt' : 'channels.columns.' + id);
  const { setNodeRef, setActivatorNodeRef, transform, transition, attributes, listeners, isDragging } = useSortable({ id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 1 : undefined }}
      className='relative flex items-center rounded-lg bg-popover hover:bg-accent data-[dragging=true]:shadow-lg'
      data-dragging={isDragging}
      data-field={id}
    >
      <Button
        type='button' variant='ghost' size='icon' className='shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing'
        {...attributes} {...listeners} ref={setActivatorNodeRef}
        aria-label={t('common.dragToReorder', { label })}
      >
        <GripVertical aria-hidden />
      </Button>
      <label htmlFor={control} className='flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm'>
        <Checkbox id={control} checked={column.getIsVisible()} onCheckedChange={(value) => column.toggleVisibility(value === true)} />
        <span className='min-w-0 [overflow-wrap:anywhere]'>{label}</span>
      </label>
      <Button
        type='button' variant='ghost' size='icon' className='shrink-0' aria-label={t('channels.columnOrder.up', { label })}
        data-testid={'channel-up-' + id} disabled={!before} onClick={() => before && move(id, before)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type='button' variant='ghost' size='icon' className='shrink-0' aria-label={t('channels.columnOrder.down', { label })}
        data-testid={'channel-down-' + id} disabled={!after} onClick={() => after && move(id, after)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </div>
  );
}

export function DataTableViewOptions<T>({ table }: { table: Table<T> }) {
  const { t } = useTranslation();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const saved = channelColumnOrder(table.getState().columnOrder);
  const columns = new Map(table.getAllLeafColumns().filter((column) => column.getCanHide()).map((column) => [column.id, column]));
  const order: string[] = (saved.length ? saved : channelOptionalFields).filter((id) => columns.has(id));
  const move = (from: string, to: string) => {
    const a = order.indexOf(from);
    const b = order.indexOf(to);
    if (a >= 0 && b >= 0 && a !== b) table.setColumnOrder(arrayMove(order, a, b));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' className='min-w-11 shrink-0' data-testid='channel-columns'
          aria-label={t('channels.columnOrder.title')} title={t('channels.columnOrder.title')}>
          <Columns3 aria-hidden />
          <span className='hidden md:inline'>{t('channels.columnOrder.title')}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align='end' aria-label={t('channels.columnOrder.title')}
        className='channel-columns-dialog w-[min(22rem,calc(100vw-1.25rem))] overflow-hidden p-2'>
        <div className='mb-1 flex items-center justify-between gap-2 px-2'>
          <h2 className='text-sm font-semibold'>{t('channels.columnOrder.title')}</h2>
          <Button type='button' variant='ghost' size='sm' data-testid='channel-column-reset' disabled={!saved.length}
            onClick={() => table.setColumnOrder([])}>
            <RotateCcw aria-hidden />{t('channels.columnOrder.reset')}
          </Button>
        </div>
        <p className='px-2 pb-2 text-xs text-muted-foreground'>{t('channels.columnOrder.hint')}</p>
        <div className='channel-columns-body min-h-0 overflow-y-auto overscroll-contain border-t pt-1'>
          <DndContext sensors={sensors} collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => { if (over) move(String(active.id), String(over.id)); }}>
            <SortableContext items={order} strategy={verticalListSortingStrategy}>
              {order.map((id, i) => (
                <ColumnItem key={id} column={columns.get(id)!} before={order[i-1]} after={order[i+1]} move={move} />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      </PopoverContent>
    </Popover>
  );
}
