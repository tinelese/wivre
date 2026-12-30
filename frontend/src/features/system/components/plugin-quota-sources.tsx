import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, Loader2, RefreshCw } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { graphqlRequest } from '@/gql/graphql';
import { usePermissions } from '@/hooks/usePermissions';
import { checkProviderQuotas } from '../data/quotas';

interface Source {
  sourceID: string;
  plugin: string;
  provider: string;
  channel: string;
  endpoint: string;
  account: number;
}

interface Reading {
  remaining: number;
  used: number | null;
  limit: number | null;
  unit: 'USD' | 'CNY' | 'EUR' | 'credits' | 'requests' | 'tokens';
  checkedAt: string;
  resetAt: string | null;
}

const sourcesQuery = `
  query PluginQuotaSources {
    pluginQuotaSources { sourceID plugin provider channel endpoint account }
  }
`;
const queryBalance = `
  mutation QueryPluginQuota($id: String!) {
    queryPluginQuota(sourceID: $id) { remaining limit used unit resetAt checkedAt }
  }
`;

// Reading a list never issues a request to a provider. The per-account action
// is a mutation with retries disabled, and its result stays local to this row.
function ProviderAccount({ source, canQuery }: { source: Source; canQuery: boolean }) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const balance = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      const result = await graphqlRequest<{ queryPluginQuota: Reading }>(queryBalance, { id: source.sourceID });
      return result.queryPluginQuota;
    },
    onError: () => void client.invalidateQueries({ queryKey: ['pluginQuotaSources'] }),
  });
  const result = balance.data;
  const date = (value: string) => new Date(value).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const amount = (value: number, unit: Reading['unit']) => {
    if (unit === 'CNY' || unit === 'USD' || unit === 'EUR') {
      return t('currencies.format', { val: value, currency: unit, locale, minimumFractionDigits: 2, maximumFractionDigits: 6 });
    }
    return value.toLocaleString(locale, { maximumFractionDigits: 6 }) + ' ' + t(`system.quota.units.${unit}`);
  };
  return (
    <li className='grid min-w-0 gap-2 py-3' data-testid='plugin-quota-source'>
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
        <div className='grid min-w-0 flex-1 gap-1 [overflow-wrap:anywhere]'>
          <strong className='text-sm font-medium'>{source.channel} · {t('system.quota.external.account', { number: source.account })}</strong>
          <span className='text-muted-foreground text-xs'>{source.plugin} · {source.provider}</span>
          <span className='text-muted-foreground break-all font-mono text-xs' dir='ltr'>{source.endpoint}</span>
        </div>
        {canQuery && (
          <Button type='button' variant='outline' size='sm' onClick={() => balance.mutate()} disabled={balance.isPending} data-testid='query-plugin-quota'>
            {balance.isPending ? <Loader2 className='size-4 animate-spin' /> : <RefreshCw className='size-4' />}
            {t('system.quota.external.query')}
          </Button>
        )}
      </div>
      <div role='status' className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums [overflow-wrap:anywhere]'>
        {balance.isError && <span className='text-destructive'>{t('system.quota.external.failed')}</span>}
        {result && <>
          <strong className='text-foreground font-medium' data-testid='queried-remaining'>{t('system.quota.external.left', { value: amount(result.remaining, result.unit) })}</strong>
          {result.used != null && <span>{t('system.quota.external.used', { value: amount(result.used, result.unit) })}</span>}
          {result.limit != null && <span>{t('system.quota.external.limit', { value: amount(result.limit, result.unit) })}</span>}
          {result.resetAt && <time dateTime={result.resetAt}>{t('system.quota.external.reset', { time: date(result.resetAt) })}</time>}
          <time dateTime={result.checkedAt}>{t('system.quota.external.checked', { time: date(result.checkedAt) })}</time>
        </>}
      </div>
    </li>
  );
}

function usePluginQuotaSources() {
  const { hasSystemScope } = usePermissions();
  const visible = hasSystemScope('read_plugins') && hasSystemScope('read_channels') && hasSystemScope('read_settings');
  const sources = useQuery({
    queryKey: ['pluginQuotaSources'],
    enabled: visible,
    queryFn: async () => (await graphqlRequest<{ pluginQuotaSources: Source[] }>(sourcesQuery)).pluginQuotaSources,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return { visible, sources, canQuery: hasSystemScope('write_channels') };
}

export function PluginQuotaMenu() {
  const { t } = useTranslation();
  const { visible, sources } = usePluginQuotaSources();
  if (!visible || !sources.data?.length) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type='button' data-testid='provider-quota-menu' aria-label={t('system.providerQuota.title')} className='hover:bg-muted rounded-md p-2'>
          <Gauge aria-hidden className='text-muted-foreground size-5' />
        </button>
      </PopoverTrigger>
      <PopoverContent align='end' className='max-h-[70dvh] w-96 max-w-[calc(100vw-2rem)] overflow-auto'>
        <PluginQuotaSources hasBuiltIn={false} />
      </PopoverContent>
    </Popover>
  );
}

export function PluginQuotaSources({ hasBuiltIn }: { hasBuiltIn: boolean }) {
  const { t } = useTranslation();
  const { visible, sources, canQuery } = usePluginQuotaSources();
  const { checkRouteAccess } = useRoutePermissions();
  if (visible && sources.isLoading) return <Loader2 className='size-4 animate-spin' />;
  if (visible && sources.isError) {
    return <Button type='button' variant='outline' onClick={() => void sources.refetch()}>{t('common.errors.loadFailed')} · {t('common.buttons.retry')}</Button>;
  }
  if (!visible || !sources.data?.length) {
    return hasBuiltIn ? null : (
      <div className='space-y-3' data-testid='provider-quota-empty'>
        <p className='text-muted-foreground text-sm leading-relaxed'>{t('system.quota.collection.empty')}</p>
        <div className='flex flex-wrap gap-2'>
          {checkRouteAccess('/channels').hasAccess && <Button asChild variant='outline' size='sm'><Link to='/channels'>{t('system.quota.collection.openChannels')}</Link></Button>}
          {checkRouteAccess('/plugins').hasAccess && <Button asChild variant='outline' size='sm'><Link to='/plugins'>{t('system.quota.collection.openPlugins')}</Link></Button>}
        </div>
      </div>
    );
  }
  return (
    <section aria-label={t('system.quota.external.title')} className={hasBuiltIn ? 'mt-5 border-t pt-4' : ''}>
      <h3 className='text-sm font-medium'>{t('system.quota.external.title')}</h3>
      <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>{t('system.quota.external.description')}</p>
      <ul className='divide-y'>
        {sources.data.map(source => <ProviderAccount key={source.sourceID} source={source} canQuery={canQuery} />)}
      </ul>
    </section>
  );
}

export function RefreshProviderQuotas({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const client = useQueryClient();
  const refresh = useMutation({
    retry: false,
    mutationFn: () => checkProviderQuotas(),
    onSuccess: () => client.invalidateQueries({ queryKey: ['provider-quotas'] }),
  });
  if (!hasSystemScope('write_channels')) return null;
  return (
    <div className='flex flex-wrap items-center gap-3'>
      <Button type='button' size='sm' variant='outline' disabled={disabled || refresh.isPending} onClick={() => refresh.mutate()}>
        {refresh.isPending ? <Loader2 className='size-4 animate-spin' /> : <RefreshCw className='size-4' />}
        {t('system.quota.collection.query')}
      </Button>
      <span className='text-muted-foreground text-xs' role='status'>
        {refresh.isSuccess && t('system.quota.collection.queried')}
        {refresh.isError && t('system.quota.external.failed')}
      </span>
    </div>
  );
}
