import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePermissions } from '@/hooks/usePermissions';
import { useUpdateChannelSettings } from '@/features/channels/data/channels';
import type { ChannelBudget } from '@/features/channels/data/schema';
import { usePlugins } from '@/features/plugins/data/plugins';
import { useBudgetChannels } from '../data/budgets';
import type { BudgetRow } from '../data/quotas';
import { useGeneralSettings } from '../data/system';
import { BudgetStatus } from './budget-status';

export function ChannelBudgets() {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const canRead = hasSystemScope('read_channels');
  const canEdit = hasSystemScope('write_channels') && hasSystemScope('write_settings');
  const query = useBudgetChannels(canRead);
  const [editing, setEditing] = useState<BudgetRow | 'new' | null>(null);
  if (!canRead) return null;
  const existing = query.data?.filter(row => row.settings?.usageBudget) ?? [];
  const available = query.data?.filter(row => !row.settings?.usageBudget) ?? [];
  return (
    <Card data-testid='channel-budgets'>
      <CardHeader>
        <CardTitle className='flex flex-wrap items-center justify-between gap-2'>
          {t('system.budget.title')}
          {canEdit && available.length > 0 && <Button type='button' data-testid='budget-add' variant='outline'
            onClick={() => setEditing('new')}>{t('system.budget.add')}</Button>}
        </CardTitle>
        <CardDescription>{t('system.budget.intro')}</CardDescription>
      </CardHeader>
      <CardContent className='divide-y'>
        {query.isError && <Button type='button' variant='outline' onClick={() => void query.refetch()}>{t('common.buttons.retry')}</Button>}
        {query.isPending && <p role='status'>{t('common.loading')}</p>}
        {query.data?.length === 0 && <p className='text-sm text-muted-foreground'>{t('system.budget.noChannels')}</p>}
        {existing.map(row => (
          <div key={row.id} className='flex items-center gap-4 py-3'>
            <BudgetStatus row={row} />
            {canEdit && <Button type='button' variant='outline' data-testid='budget-edit'
              aria-label={t('common.buttons.edit') + ' · ' + row.name} onClick={() => setEditing(row)}>{t('common.buttons.edit')}</Button>}
          </div>
        ))}
      </CardContent>
      {editing && <BudgetEditor rows={editing === 'new' ? available : [editing]}
        done={() => { setEditing(null); void query.refetch(); }} close={() => setEditing(null)} />}
    </Card>
  );
}

function BudgetEditor({ rows, done, close }: { rows: BudgetRow[]; done: () => void; close: () => void }) {
  const { t, i18n } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const plugins = usePlugins(hasSystemScope('read_plugins'));
  const templates = hasSystemScope('read_plugins') ? plugins.data?.plugins.filter(plugin => plugin.enabled)
    .flatMap(plugin => (plugin.providers ?? []).flatMap(provider => provider.quota
      ? [{ id: plugin.pluginID + '/' + provider.id, label: plugin.name + ' · ' + provider.name, rule: provider.quota }] : [])) ?? [] : [];
  const { data: settings } = useGeneralSettings();
  const { mutate, isPending } = useUpdateChannelSettings();
  const initial = rows[0]?.settings?.usageBudget;
  const [channel, setChannel] = useState(rows[0]?.id ?? '');
  const [period, setPeriod] = useState<ChannelBudget['period']>(initial?.period ?? 'month');
  const [metric, setMetric] = useState<ChannelBudget['metric']>(initial?.metric ?? 'tokens');
  const [amount, setAmount] = useState(initial ? String(initial.limit) : '');
  const limit = Number(amount);
  const currency = metric === 'cost' ? settings?.currencyCode ?? '' : '';
  const valid = rows.some(row => row.id === channel) && limit > 0 && limit <= Number.MAX_SAFE_INTEGER &&
    (metric === 'cost' ? !!currency : Number.isSafeInteger(limit));
  const apply = (rule: ChannelBudget | null) => {
    if (!channel || isPending) return;
    mutate({ id: channel, patch: { usageBudget: rule } }, { onSuccess: done });
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !isPending) close(); }}>
      <DialogContent data-testid='budget-editor'>
        <DialogHeader>
          <DialogTitle>{t('system.budget.title')}</DialogTitle>
          <DialogDescription>{t('system.budget.hint')}</DialogDescription>
        </DialogHeader>
        <form className='grid gap-4' onSubmit={e => { e.preventDefault(); if (valid) apply({ limit, period, metric, currency }); }}>
          <div className='grid min-w-0 gap-1.5'>
            <Label htmlFor='budget-channel'>{t('system.budget.channel')}</Label>
            <Select value={channel} onValueChange={setChannel} disabled={!!initial}>
              <SelectTrigger className='w-full min-w-0' id='budget-channel'><SelectValue /></SelectTrigger>
              <SelectContent>{rows.map(row => <SelectItem key={row.id} value={row.id}>{row.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {templates.length > 0 && <div className='grid gap-2'>
            <p className='text-sm font-medium'>{t('system.budget.templates')}</p>
            {templates.map(({id, label, rule}) => <Button key={id} type='button' variant='outline'
              className='h-auto min-h-11 justify-start whitespace-normal text-left' disabled={!!rule.currency && rule.currency !== settings?.currencyCode}
              onClick={() => { setMetric(rule.metric); setPeriod(rule.period); setAmount(String(rule.limit)); }}>
              {label} · {rule.currency ? t('currencies.format', {
                val: rule.limit, currency: rule.currency, locale: i18n.language, maximumFractionDigits: 6,
              }) : rule.limit.toLocaleString(i18n.language) + ' ' + t('system.budget.' + rule.metric)} · {t('system.budget.' + rule.period)}
            </Button>)}
          </div>}
          <div className='grid grid-cols-2 gap-3'>
            <div className='grid gap-1.5'>
              <Label htmlFor='budget-metric'>{t('system.budget.metric')}</Label>
              <Select value={metric} onValueChange={value => setMetric(value as ChannelBudget['metric'])}>
                <SelectTrigger id='budget-metric' className='w-full'><SelectValue /></SelectTrigger>
                <SelectContent>{['tokens','records','cost'].map(value =>
                  <SelectItem key={value} value={value}>{t('system.budget.' + value)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className='grid gap-1.5'>
              <Label htmlFor='budget-period'>{t('system.budget.period')}</Label>
              <Select value={period} onValueChange={value => setPeriod(value as ChannelBudget['period'])}>
                <SelectTrigger id='budget-period' className='w-full'><SelectValue /></SelectTrigger>
                <SelectContent>{['day','week','month'].map(value =>
                  <SelectItem key={value} value={value}>{t('system.budget.' + value)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor='budget-limit'>{t('system.budget.limit')} {currency}</Label>
            <Input id='budget-limit' type='number' min='0' step={metric === 'cost' ? 'any' : '1'} required
              value={amount} onChange={e => setAmount(e.target.value)} aria-invalid={!!amount && !valid} />
          </div>
          <DialogFooter>
            {initial && <Button type='button' variant='ghost' data-testid='budget-clear' disabled={isPending}
              onClick={() => apply(null)}>{t('system.budget.remove')}</Button>}
            <Button type='button' variant='outline' disabled={isPending} onClick={close}>{t('common.buttons.cancel')}</Button>
            <Button type='submit' data-testid='budget-save' disabled={!valid || isPending}>{t('common.buttons.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
