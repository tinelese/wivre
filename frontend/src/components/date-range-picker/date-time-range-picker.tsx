import * as React from 'react'
import { format, parseISO } from 'date-fns'
import { useMediaMatch } from '@/hooks/use-mobile'
import { enUS, zhCN } from 'date-fns/locale'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { DayPicker, type DateRange } from 'react-day-picker'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useClickOutside } from '@/hooks/use-click-outside'
import { Button } from '@/components/ui/button'
import { buildDateRangeWhereClause, type DateTimeRangeValue } from '@/utils/date-range'
import {
  DEFAULT_END_TIME,
  DEFAULT_START_TIME,
  defaultDateTimeRangeValue,
  isSameTime,
  normalizeDateTimeRangeValue,
} from '@/utils/date-range'
import { dayPickerClassNames } from './day-picker-config'
import { TimeField } from './time-field'
import { addMonthsSafe, formatRange, parseTimeString, timeToString } from './utils'

export interface DateTimeRangePickerProps {
  value?: DateTimeRangeValue
  onChange?: (next: DateTimeRangeValue | undefined) => void
  onCancel?: () => void
  onConfirm?: (next: DateTimeRangeValue) => void
  className?: string
  /** Rendered in the header, right of the selected range. */
  headerExtra?: React.ReactNode
}

export function DateTimeRangePicker(props: DateTimeRangePickerProps) {
  const { value, onChange, onCancel, onConfirm, className } = props
  const { t, i18n } = useTranslation()
  const isControlled = Object.prototype.hasOwnProperty.call(props, 'value')
  const normalizedValue = React.useMemo(() => normalizeDateTimeRangeValue(value), [value])
  const [internal, setInternal] = React.useState<DateTimeRangeValue>(() => normalizedValue)

  React.useEffect(() => {
    if (!isControlled) return
    setInternal(normalizedValue)
  }, [isControlled, normalizedValue])

  const emit = React.useCallback(
    (next: DateTimeRangeValue) => {
      if (!isControlled) setInternal(next)
      onChange?.(next)
    },
    [isControlled, onChange]
  )

  const handleReset = React.useCallback(() => {
    const next = defaultDateTimeRangeValue()
    if (!isControlled) setInternal(next)
    onChange?.(undefined)
  }, [isControlled, onChange])

  const range: DateRange | undefined =
    internal.from || internal.to ? { from: internal.from, to: internal.to } : undefined

  const [month, setMonth] = React.useState<Date>(() => internal.from ?? new Date())
  React.useEffect(() => {
    if (internal.from) setMonth(internal.from)
  }, [internal.from])

  const [openPanel, setOpenPanel] = React.useState<'start' | 'end' | null>(null)
  const startOpen = openPanel === 'start'
  const endOpen = openPanel === 'end'
  const startWrapRef = React.useRef<HTMLDivElement>(null)
  const endWrapRef = React.useRef<HTMLDivElement>(null)
  const closePanel = React.useCallback(() => setOpenPanel(null), [])
  useClickOutside(startWrapRef, closePanel, startOpen)
  useClickOutside(endWrapRef, closePanel, endOpen)

  const toggleStart = React.useCallback(() => {
    setOpenPanel((current) => (current === 'start' ? null : 'start'))
  }, [])

  const toggleEnd = React.useCallback(() => {
    setOpenPanel((current) => (current === 'end' ? null : 'end'))
  }, [])

  const headerText = React.useMemo(
    () => formatRange(internal.from, internal.to, t('common.filters.dateRange'), i18n.language),
    [internal.from, internal.to, t, i18n.language]
  )

  const startActive = startOpen || !isSameTime(internal.startTime, DEFAULT_START_TIME)
  const endActive = endOpen || !isSameTime(internal.endTime, DEFAULT_END_TIME)

  const compact = useMediaMatch('(max-width: 47.99rem), (max-height: 42rem), (pointer: coarse)')
  const times = buildDateRangeWhereClause(internal)
  const invalid = Boolean(times.createdAtGTE && times.createdAtLTE && times.createdAtGTE > times.createdAtLTE)
  const footer = (
    <div className='bg-popover sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t p-3'>
      {invalid && <span role='alert' className='text-destructive basis-full text-sm'>{t('wivre.invalidRange')}</span>}
      <Button variant='ghost' type='button' className='mr-auto' onClick={handleReset}>{t('common.filters.reset')}</Button>
      <Button variant='outline' type='button' onClick={onCancel}>{t('common.buttons.cancel')}</Button>
      <Button type='button' data-testid='date-apply' disabled={invalid} onClick={() => onConfirm?.(internal)}>{t('common.buttons.confirm')}</Button>
    </div>
  )

  if (compact) {
    return (
      <div className={cn('wivre-compact-range', className)} data-testid='compact-range' lang={i18n.language}>
        <div className='grid min-w-0 gap-3 p-3'>
          {props.headerExtra}
          {(['from', 'to'] as const).map(field => {
            const date = internal[field]
            const clock = field === 'from' ? 'startTime' : 'endTime'
            const title = t(field === 'from' ? 'wivre.startDate' : 'wivre.endDate')
            const fallback = field === 'from' ? DEFAULT_START_TIME : DEFAULT_END_TIME
            return (
              <fieldset key={field}>
                <legend>{title}</legend>
                <div>
                  <input type='date' data-testid={'date-' + field} aria-label={title}
                    value={date ? format(date, 'yyyy-MM-dd') : ''}
                    onChange={event => {
                      const raw = event.target.value
                      emit({ ...internal, [field]: raw ? parseISO(raw) : undefined })
                    }} />
                  <input type='time' step='1' aria-label={t(field === 'from' ? 'common.filters.startTime' : 'common.filters.endTime')}
                    value={timeToString(internal[clock])}
                    onChange={event => emit({ ...internal, [clock]: parseTimeString(event.target.value, fallback) ?? fallback })} />
                </div>
              </fieldset>
            )
          })}
        </div>
        {footer}
      </div>
    )
  }

  return (
    <div className={cn('bg-popover max-w-[min(45rem,calc(100vw-1rem))] rounded-3xl border', className)}>
      <div className='flex flex-wrap items-center gap-3 border-b p-4'>
        <div className='flex min-w-0 items-center gap-2 text-sm font-medium'>
          <Calendar className='size-4 shrink-0' />
          <span>{headerText}</span>
        </div>
        {props.headerExtra}
        <div className='ml-auto flex gap-1'>
          <Button type='button' size='icon' variant='ghost' aria-label={t('wivre.previousMonth')}
            onClick={() => setMonth(m => addMonthsSafe(m, -1))}><ChevronLeft /></Button>
          <Button type='button' size='icon' variant='ghost' aria-label={t('wivre.nextMonth')}
            onClick={() => setMonth(m => addMonthsSafe(m, 1))}><ChevronRight /></Button>
        </div>
      </div>
      <div className='p-5'>
        <div>
          <DayPicker
            mode='range'
            selected={range}
            onSelect={(next) => {
              emit({
                ...internal,
                from: next?.from,
                to: next?.to,
              })
            }}
            month={month}
            onMonthChange={setMonth}
            numberOfMonths={2}
            showOutsideDays
            fixedWeeks
            weekStartsOn={0}
            classNames={dayPickerClassNames}
            locale={i18n.language.startsWith('zh') ? zhCN : enUS}
          />
        </div>
      </div>

      <div className='bg-muted/40 border-t px-5 py-4'>
        <div className='flex flex-col gap-6 md:flex-row'>
          <TimeField
            label={t('common.filters.startTime')}
            value={internal.startTime}
            active={startActive}
            open={startOpen}
            onToggle={toggleStart}
            onChange={(next) => emit({ ...internal, startTime: next })}
            onClose={closePanel}
            closeLabel={t('common.close')}
            wrapperRef={startWrapRef}
          />

          <TimeField
            label={t('common.filters.endTime')}
            value={internal.endTime}
            active={endActive}
            open={endOpen}
            onToggle={toggleEnd}
            onChange={(next) => emit({ ...internal, endTime: next })}
            onClose={closePanel}
            closeLabel={t('common.close')}
            wrapperRef={endWrapRef}
          />
        </div>
      </div>

      {footer}
    </div>
  )
}
