'use client';

import { DraftGuard } from './draft-guard';

import React, { useState, useEffect } from 'react';
import { Clock3, Coins, Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { AutoCompleteSelect } from '@/components/auto-complete-select';
import { useSystemContext } from '../context/system-context';
import { currencyCodes } from '../data/currencies';
import {
  useGeneralSettings,
  useUpdateGeneralSettings,
} from '../data/system';
import { GMTTimeZoneOptions } from '../data/timezones';

export function GeneralSettings() {
  const { t, i18n } = useTranslation();
  const { data: settings, isLoading: isLoadingSettings } = useGeneralSettings();
  const updateSettings = useUpdateGeneralSettings();
  const { isLoading, setIsLoading } = useSystemContext();

  const [currencyCode, setCurrencyCode] = useState('USD');
  const [sampleTime] = useState(() => new Date());
  const [timezone, setTimezone] = useState('UTC');

  const currencyItems = React.useMemo(
    () =>
      currencyCodes.map((code) => ({
        value: code,
        label: t(`currencies.${code}`),
      })),
    [t]
  );

  const timezoneItems = React.useMemo(() => GMTTimeZoneOptions, []);

  // Update local state when settings are loaded
  useEffect(() => {
    if (settings) {
      setCurrencyCode(settings.currencyCode || 'USD');
      setTimezone(settings.timezone || 'UTC');
    }
  }, [settings]);

  const handleSave = async () => {
    setIsLoading(true);
    try {
      await updateSettings.mutateAsync({
        currencyCode: currencyCode.trim(),
        timezone: timezone.trim(),
      });
    } finally {
      setIsLoading(false);
    }
  };

  const hasChanges = settings
    ? settings.currencyCode !== currencyCode || settings.timezone !== timezone
    : false;

  if (isLoadingSettings) {
    return (
      <div className='flex h-32 items-center justify-center'>
        <Loader2 className='h-6 w-6 animate-spin' />
        <span className='text-muted-foreground ml-2'>{t('common.loading')}</span>
      </div>
    );
  }
  if (!settings) return <p role='alert'>{t('common.errors.loadFailed')}</p>;

  // Keep the same instant while comparing time zones. Older WebViews may
  // lack a recent IANA alias, so the raw zone is always shown as well.
  const locale = i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  let amount = currencyCode;
  let localTime = timezone;
  try {
    amount = new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode }).format(1234.56);
  } catch { /* Unrecognized currency on this device. */ }
  try {
    localTime = new Intl.DateTimeFormat(locale, {
      timeZone: timezone, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(sampleTime);
  } catch { /* Unrecognized time zone on this device. */ }

  return (
    <section className='wivre-region' aria-label={t('system.general.title')}>
      <div className='wivre-format-preview' aria-live='polite' data-testid='regional-preview'>
        <h2>{t('system.general.preview')}</h2>
        <div><Coins aria-hidden /><span>{currencyCode}</span><strong>{amount}</strong></div>
        <div><Clock3 aria-hidden /><span>{timezone}</span><strong>{localTime}</strong></div>
      </div>
      <div className='wivre-region-fields'>
        {([
          ['currencyCode', 'currency-code', currencyCode, setCurrencyCode, currencyItems],
          ['timezone', 'timezone', timezone, setTimezone, timezoneItems],
        ] as const).map(([field, id, value, select, items]) => (
          <div key={field}>
            <div>
              <Label htmlFor={id}>{t('system.general.' + field + '.label')}</Label>
              <p id={id + '-help'}>{t('system.general.' + field + '.description')}</p>
            </div>
            <AutoCompleteSelect
              inputProps={{ id, 'aria-describedby': id + '-help' }}
              selectedValue={value}
              onSelectedValueChange={select}
              items={items}
              placeholder={t('system.general.' + field + '.placeholder')}
              isLoading={isLoadingSettings}
            />
          </div>
        ))}
      </div>
      {hasChanges && settings && (
        <>
            <DraftGuard dirty={hasChanges}/>
            <div className='wivre-settings-save flex flex-wrap justify-end'>
          <Button variant='outline' disabled={isLoading || updateSettings.isPending} onClick={() => {
            setCurrencyCode(settings.currencyCode || 'USD');
            setTimezone(settings.timezone || 'UTC');
          }}>{t('system.general.revert')}</Button>
          <Button onClick={handleSave} disabled={isLoading || updateSettings.isPending}>
            {isLoading || updateSettings.isPending
              ? <><Loader2 className='animate-spin' />{t('system.buttons.saving')}</>
              : <><Save />{t('system.buttons.save')}</>}
          </Button>
        </div>
          </>
      )}
    </section>
  );
}
