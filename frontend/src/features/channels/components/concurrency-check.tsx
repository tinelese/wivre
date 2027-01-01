import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Channel } from '../data/schema';
import { runChannelProbe } from '../data/active-probes';

interface Props {
  channel: Channel;
  clearAutomatic: () => void;
  currentValue: number | null;
  fill: (count: number, automatic: boolean) => boolean;
}

export function ConcurrencyCheck({ channel, fill, clearAutomatic, currentValue }: Props) {
  const { t } = useTranslation();
  const credentials = channel.credentials;
  const keys = credentials?.isOAuth || channel.type === 'gemini_vertex' ? [] : [
    ...(credentials?.apiKey ? [credentials.apiKey] : []), ...(credentials?.apiKeys ?? []),
  ];
  const enabled = keys.map((key, index) => ({ key, index })).filter(({ key }) =>
    key?.trim() && !channel.disabledAPIKeys?.some(item =>
      item.key === key && !(item.expiresAt && Date.parse(item.expiresAt) < Date.now())));
  const [slot, setSlot] = useState(enabled[0]?.index ?? 0);
  const [model, setModel] = useState(channel.supportedModels.includes(channel.defaultTestModel)
    ? channel.defaultTestModel : channel.supportedModels[0]);
  const [filled, setFilled] = useState(false);
  const probe = useMutation({
    retry: false,
    onError: () => { /* Show the inline error once, next to the control. */ },
    mutationFn: () => runChannelProbe(channel, 'concurrency', model, slot),
  });
  if (!enabled.length || !model || channel.status !== 'enabled' || channel.settings?.realtime?.enabled) return null;
  const result = probe.data;
  const suggested = result?.declared ?? result?.observed;
  return (
    <section className='grid min-w-0 gap-2 rounded-xl border p-3 text-sm' data-testid='probe-concurrency'>
      <div className='flex flex-wrap items-center gap-2'>
        <select className='min-h-11 min-w-0 max-w-full rounded-lg border bg-background px-2'
          aria-label={t('wivre.accessKey')} value={slot} disabled={probe.isPending}
          onChange={event => { setSlot(Number(event.target.value)); clearAutomatic(); probe.reset(); setFilled(false); }}>
          {enabled.map(({ index }) => <option key={index} value={index}>{t('probe.slot', { index: index + 1 })}</option>)}
        </select>
        <select className='min-h-11 min-w-0 max-w-full flex-1 truncate rounded-lg border bg-background px-2'
          aria-label={t('probe.model')} value={model} disabled={probe.isPending}
          onChange={event => { setModel(event.target.value); clearAutomatic(); probe.reset(); setFilled(false); }}>
          {channel.supportedModels.map(id => <option key={id} value={id}>{id}</option>)}
        </select>
        <Button type='button' variant='outline' disabled={probe.isPending} onClick={() => {
          clearAutomatic();
          setFilled(false);
          probe.mutate(undefined, {
            onSuccess: data => {
              if (data.declared && enabled.length === 1) setFilled(fill(data.declared, true));
            },
          });
        }}>
          {probe.isPending && <LoaderCircle className='animate-spin' aria-hidden />}
          {t('probe.capacity')}
        </Button>
      </div>
      <p className='text-muted-foreground'>{t('probe.capacityHint')}</p>
      {probe.isError && <p role='alert'>{t('probe.error')}</p>}
      {result && (
        <div aria-live='polite' className='space-y-1'>
          {result.declared && <p>{t('probe.declared', { count: result.declared })}</p>}
          {result.observed && <p>{t('probe.observed', { count: result.observed })}</p>}
          {result.reason && <p>{t('probe.' + result.reason)} {result.statusCode && 'HTTP ' + result.statusCode}</p>}
          {filled && currentValue === suggested ? <p>{t('probe.filled')}</p> : suggested && result.success && (
            <Button type='button' variant='outline' onClick={() => setFilled(fill(suggested, false))}>
              {t('probe.apply', { count: suggested })}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
