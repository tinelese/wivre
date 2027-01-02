import { useRef, useState, type FocusEvent } from 'react';
import type { Table } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, GripVertical, LockKeyhole, Palette, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { MetricColorDialog } from './metric-color-dialog';
import { useRequestColumnDrag } from './requests-column-drag';
import {
  MAX_REQUEST_COLUMN_WIDTH,
  REQUEST_DENSITIES,
  minimumRequestWidth,
  clampRequestWidth,
  type RequestLayoutControls,
} from './requests-layout';
import './requests-layout.css';

interface DataTableViewOptionsProps<TData> {
  table: Table<TData>;
  getColumnLabel: (id: string) => string;
  layout: RequestLayoutControls;
}

function WidthInput({ id, label, layout }: { id: string; label: string; layout: RequestLayoutControls }) {
  const { t } = useTranslation();
  const width = layout.value.widths[id];

  const commit = (event: FocusEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const number = input.valueAsNumber;
    if (input.validity.badInput) {
      input.value = width?.toString() ?? '';
      return;
    }
    if (!input.value) {
      if (width !== undefined) layout.resize(id);
      return;
    }
    if (Number.isFinite(number)) {
      const bounded = clampRequestWidth(id, number);
      input.value = String(bounded);
      if (bounded !== width) layout.resize(id, bounded);
    }
  };

  return (
    <input
      key={width ?? 'auto'}
      className='request-layout-width'
      type='number'
      inputMode='numeric'
      data-testid={'request-column-width-' + id}
      aria-label={t('requests.layout.width', { field: label })}
      title={t('requests.layout.width', { field: label })}
      placeholder={t('requests.layout.auto')}
      min={minimumRequestWidth(id)}
      max={MAX_REQUEST_COLUMN_WIDTH}
      defaultValue={width ?? ''}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export function DataTableViewOptions<TData>({ table, getColumnLabel, layout }: DataTableViewOptionsProps<TData>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [colors, setColors] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const available = table.getAllLeafColumns().filter((column) => column.getCanHide() && !column.getIsVisible());
  const visible = table.getVisibleLeafColumns();
  const currentSort = table.getState().sorting[0];
  const ids = visible.map((column) => column.id);

  const move = (id: string, target: string) => {
    if (!target) return;
    const control = document.activeElement;
    layout.move(id, target);
    setAnnouncement(t('requests.layout.moved', { field: getColumnLabel(id), position: ids.indexOf(target) + 1 }));
    if (control instanceof HTMLButtonElement && control.matches('.request-layout-move:focus-visible')) {
      requestAnimationFrame(() => control.focus());
    }
  };
  const drag = useRequestColumnDrag(ids, move);

  const toggle = (id: string, checked: boolean) => {
    const column = table.getColumn(id);
    if (!column?.getCanHide()) return;
    const keyboard = document.activeElement?.matches(':focus-visible');
    if (!checked && column.getIsSorted()) column.clearSorting();
    column.toggleVisibility(checked);
    // This control moves between the visible/available lists. Transfer focus
    // to the new instance, including when the last hidden column is added.
    if (keyboard) {
      requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('[data-testid="request-column-toggle-' + id + '"]')?.focus());
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          type='button'
          variant='outline'
          data-testid='request-columns'
          title={t('requests.layout.title')}
        >
          <SlidersHorizontal aria-hidden />
          <span>{t('requests.layout.customize')}</span>
        </Button>
      </SheetTrigger>
      <SheetContent
        ref={panel}
        className='request-layout-panel'
        data-testid='request-layout-panel'
        data-native-titlebar={(window as Window & { __WIVRE_VIEW__?: boolean }).__WIVRE_VIEW__ || undefined}
      >
        <SheetHeader>
          <SheetTitle>{t('requests.layout.title')}</SheetTitle>
          <SheetDescription>{t('requests.layout.description')}</SheetDescription>
        </SheetHeader>
        <div className='request-layout-body'>
          <fieldset className='request-layout-density'>
            <legend>{t('requests.layout.density')}</legend>
            <div>
              {REQUEST_DENSITIES.map((density) => (
                <button
                  type='button'
                  key={density}
                  data-testid={'request-density-' + density}
                  aria-pressed={layout.value.density === density}
                  onClick={() => layout.setDensity(density)}
                >
                  <span className='request-density-sample' data-density={density} aria-hidden><i /><i /><i /></span>
                  {t('requests.layout.' + density)}
                </button>
              ))}
            </div>
          </fieldset>
          <label className='request-layout-wide'>
            <Checkbox
              data-testid='request-layout-wide'
              checked={layout.value.wide}
              onCheckedChange={(checked) => layout.setWide(checked === true)}
            />
            <span>{t('requests.layout.wide')}</span>
          </label>
          <div className='request-layout-heading'>
            <h3>{t('requests.layout.visible')} <span>{visible.length}</span></h3>
            <span>{t('requests.layout.pixels')}</span>
          </div>
          <p className='sr-only' aria-live='polite'>{announcement}</p>
          <ol className='request-layout-visible'>
            {visible.map((column, index) => {
              const id = column.id;
              const label = getColumnLabel(id);
              return (
                <li key={id} data-column={id} {...drag.destination(id)}>
                  <span className='request-layout-grip' title={t('common.dragToReorder', { label })} {...drag.handle(id)}>
                    <GripVertical aria-hidden />
                  </span>
                  {column.getCanHide() ? (
                    <label>
                      <Checkbox
                        data-testid={'request-column-toggle-' + id}
                        checked
                        onCheckedChange={(checked) => toggle(id, checked === true)}
                      />
                      <span {...drag.handle(id)}>{label}</span>
                    </label>
                  ) : (
                    <span className='request-layout-required' title={t('requests.layout.required')}>
                      <LockKeyhole aria-hidden /><span {...drag.handle(id)}>{label}</span>
                      <span className='sr-only'>{t('requests.layout.required')}</span>
                    </span>
                  )}
                  <WidthInput id={id} label={label} layout={layout} />
                  <button
                    type='button'
                    className='request-layout-move'
                    data-testid={'request-column-up-' + id}
                    aria-label={t('requests.layout.up', { field: label })}
                    title={t('requests.layout.up', { field: label })}
                    aria-disabled={index === 0}
                    onClick={() => move(id, ids[index - 1])}
                  >
                    <ArrowUp aria-hidden />
                  </button>
                  <button
                    type='button'
                    className='request-layout-move'
                    data-testid={'request-column-down-' + id}
                    aria-label={t('requests.layout.down', { field: label })}
                    title={t('requests.layout.down', { field: label })}
                    aria-disabled={index === visible.length - 1}
                    onClick={() => move(id, ids[index + 1])}
                  >
                    <ArrowDown aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
          {available.length > 0 && (
            <>
              <div className='request-layout-heading'>
                <h3>{t('requests.layout.available')} <span>{available.length}</span></h3>
              </div>
              <div className='request-layout-hidden'>
                {available.map(({ id }) => (
                  <label key={id}>
                    <Checkbox
                      data-testid={'request-column-toggle-' + id}
                      checked={false}
                      onCheckedChange={(checked) => toggle(id, checked === true)}
                    />
                    <span>{getColumnLabel(id)}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          <label className='request-layout-sort'>
            <span>{t('requests.list.order')}</span>
            <select
              value={currentSort ? currentSort.id + (currentSort.desc ? '-desc' : '-asc') : ''}
              onChange={(event) => {
                const [id, direction] = event.currentTarget.value.split('-');
                table.setSorting(id ? [{ id, desc: direction === 'desc' }] : []);
              }}
            >
              <option value=''>{t('requests.layout.newest')}</option>
              {visible.filter((column) => column.getCanSort()).map(({ id }) => (
                <optgroup key={id} label={getColumnLabel(id)}>
                  <option value={id + '-asc'}>{getColumnLabel(id)} · {t('common.sort.ascending')}</option>
                  <option value={id + '-desc'}>{getColumnLabel(id)} · {t('common.sort.descending')}</option>
                </optgroup>
              ))}
            </select>
          </label>
          <Button type='button' variant='outline' onClick={() => setColors(true)}>
            <Palette aria-hidden />{t('requests.metricColors.open')}
          </Button>
        </div>
        <div className='request-layout-footer'>
          {layout.temporary && <p role='status'>{t('requests.layout.temporary')}</p>}
          <Button
            type='button'
            variant='ghost'
            data-testid='request-layout-reset'
            onClick={() => {
              layout.reset();
              setAnnouncement(t('requests.layout.reset'));
            }}
          >
            <RotateCcw aria-hidden />{t('requests.layout.reset')}
          </Button>
          <Button type='button' onClick={() => setOpen(false)}>{t('common.close')}</Button>
        </div>
        {colors && <MetricColorDialog open={colors} onOpenChange={setColors} />}
      </SheetContent>
    </Sheet>
  );
}
