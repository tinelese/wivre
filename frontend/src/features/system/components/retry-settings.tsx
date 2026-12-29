'use client';

import { DraftGuard } from './draft-guard';

import React, { useState, useEffect, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { RESPONSE_TIMEOUT_MAX_SECONDS } from '@/config/retry-policy';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ApiKeyAutoDisableRulesEditor } from '@/features/channels/components/api-key-auto-disable-rules-editor';
import {
  type ApiKeyAutoDisableRuleFormValue,
  RECOMMENDED_GLOBAL_AUTO_DISABLE_RULES,
  serializeApiKeyAutoDisableRules,
  toApiKeyAutoDisableRuleFormValues,
} from '@/features/channels/data/auto-disable';
import { useRetryPolicy, useUpdateRetryPolicy, type RetryPolicyInput } from '../data/system';

export function RetrySettings() {
  const { t } = useTranslation();
  const { data: retryPolicy, isLoading, isError, refetch } = useRetryPolicy();
  const updateRetryPolicy = useUpdateRetryPolicy();

  const [formData, setFormData] = useState<RetryPolicyInput>({
    enabled: true,
    maxChannelRetries: 3,
    maxSingleChannelRetries: 2,
    retryDelayMs: 1000,
    streamFirstEventTimeoutSeconds: 0,
    nonStreamResponseTimeoutSeconds: 0,
    loadBalancerStrategy: 'adaptive',
    traceStickyMode: 'PREFER_PREVIOUS_CHANNEL',
    emptyResponseDetection: false,
    upstreamErrorPolicy: {
      mode: 'passthrough',
      customMessage: '',
    },
    autoDisableChannel: {
      enabled: false,
      rules: [],
    },
  });

  const [saved, setSaved] = useState('');
  const dirty = !!saved && saved !== JSON.stringify(formData);
  const resetPolicy = useCallback(() => {
    if (retryPolicy) {
      const original: RetryPolicyInput = {
        enabled: retryPolicy.enabled,
        maxChannelRetries: retryPolicy.maxChannelRetries,
        maxSingleChannelRetries: retryPolicy.maxSingleChannelRetries,
        retryDelayMs: retryPolicy.retryDelayMs,
        streamFirstEventTimeoutSeconds: retryPolicy.streamFirstEventTimeoutSeconds,
        nonStreamResponseTimeoutSeconds: retryPolicy.nonStreamResponseTimeoutSeconds,
        loadBalancerStrategy: retryPolicy.loadBalancerStrategy,
        traceStickyMode: retryPolicy.traceStickyMode,
        emptyResponseDetection: retryPolicy.emptyResponseDetection,
        upstreamErrorPolicy: {
          mode: retryPolicy.upstreamErrorPolicy?.mode || 'passthrough',
          customMessage: retryPolicy.upstreamErrorPolicy?.customMessage || '',
        },
        autoDisableChannel: {
          enabled: retryPolicy.autoDisableChannel?.enabled || false,
          rules: toApiKeyAutoDisableRuleFormValues(retryPolicy.autoDisableChannel?.rules),
        },
      };
      setSaved(JSON.stringify(original));
      setFormData(original);
    }
  }, [retryPolicy]);

  useEffect(() => { if (!dirty) resetPolicy(); }, [resetPolicy,dirty]);
  useEffect(() => {
    if (isLoading) return;
    const control = document.getElementById(location.hash.slice(1));
    if (!control) return;
    const details = control.closest('details');
    if (details) details.open = true;
    control.scrollIntoView({block:'center'});
  }, [isLoading]);

  const handleInputChange = useCallback((field: keyof RetryPolicyInput, value: string | boolean | number) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  }, []);

  const handleUpstreamErrorPolicyChange = useCallback((field: 'mode' | 'customMessage', value: string) => {
    setFormData((prev) => ({
      ...prev,
      upstreamErrorPolicy: {
        ...prev.upstreamErrorPolicy,
        [field]: value,
      },
    }));
  }, []);

  const handleAutoDisableChannelChange = useCallback((field: 'enabled', value: boolean) => {
    setFormData((prev) => ({
      ...prev,
      autoDisableChannel: {
        ...prev.autoDisableChannel,
        [field]: value,
      },
    }));
  }, []);

  const handleAutoDisableRulesChange = useCallback((rules: ApiKeyAutoDisableRuleFormValue[]) => {
    setFormData((prev) => {
      if (JSON.stringify(prev.autoDisableChannel?.rules) === JSON.stringify(rules)) {
        return prev;
      }
      return {
        ...prev,
        autoDisableChannel: {
          ...prev.autoDisableChannel,
          rules,
        },
      };
    });
  }, []);

  const insertRecommendedAutoDisableRules = useCallback(() => {
    setFormData((prev) => ({
      ...prev,
      autoDisableChannel: {
        ...prev.autoDisableChannel,
        rules: toApiKeyAutoDisableRuleFormValues(RECOMMENDED_GLOBAL_AUTO_DISABLE_RULES),
      },
    }));
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!dirty || updateRetryPolicy.isPending) return;
      const values = !formData.enabled && retryPolicy ? {
        ...formData,
        maxChannelRetries: retryPolicy.maxChannelRetries,
        maxSingleChannelRetries: retryPolicy.maxSingleChannelRetries,
        retryDelayMs: retryPolicy.retryDelayMs,
      } : formData;
      await updateRetryPolicy.mutateAsync({
        ...values,
        autoDisableChannel: {
          enabled: formData.autoDisableChannel?.enabled || false,
          rules: serializeApiKeyAutoDisableRules(toApiKeyAutoDisableRuleFormValues(formData.autoDisableChannel?.rules)),
        },
      });
      setFormData(values);
      setSaved(JSON.stringify(values));
    },
    [dirty, updateRetryPolicy, formData, retryPolicy]
  );

  function numberRow(field: 'maxChannelRetries' | 'maxSingleChannelRetries' | 'retryDelayMs'
    | 'streamFirstEventTimeoutSeconds' | 'nonStreamResponseTimeoutSeconds', id: string, unit = '') {
    const value = formData[field];
    const delay = field === 'retryDelayMs';
    return <div className='wivre-number-row' key={id} id={field === 'maxChannelRetries' ? 'retry-max-retries' : undefined}>
      <div>
        <Label htmlFor={id}>{t('system.retry.' + field + '.label')}</Label>
        <p id={id + '-hint'} className='text-muted-foreground'>{t('system.retry.' + field + '.description')}</p>
      </div>
      <div>
        <Input id={id} type='number' inputMode='numeric' required aria-describedby={id + '-hint'}
          min={delay ? 100 : 0} max={delay ? 10000 : unit ? RESPONSE_TIMEOUT_MAX_SECONDS : 10} step={delay ? 100 : 1}
          value={Number.isFinite(value) ? value : ''} onChange={event => handleInputChange(field, event.target.valueAsNumber)} />
        {unit && <span aria-hidden>{unit}</span>}
      </div>
    </div>;
  }

  if (isLoading) {
    return (
      <div className='flex items-center justify-center p-8'>
        <Loader2 className='h-8 w-8 animate-spin' />
      </div>
    );
  }

  if (isError || !retryPolicy) return <Button variant='outline' onClick={()=>void refetch()}>{t('common.errors.loadFailed')} · {t('common.buttons.retry')}</Button>;
  return (
    <Card>
      <DraftGuard dirty={dirty}/>
      <CardContent>
        <form onSubmit={handleSubmit}>
          <fieldset className='wivre-retry min-w-0 space-y-3' disabled={updateRetryPolicy.isPending}>
          <div className='flex min-h-12 items-center justify-between gap-4' id='retry-enabled-switch'>
            <div>
              <Label htmlFor='retry-enabled'>{t('system.retry.enabled.label')}</Label>
              <p className='text-muted-foreground'>{t('system.retry.enabled.description')}</p>
            </div>
            <Switch id='retry-enabled' checked={formData.enabled} onCheckedChange={enabled => handleInputChange('enabled', enabled)} />
          </div>

          {formData.enabled && <section>
            <h2 className='wivre-policy-heading'>{t('system.retry.limits')}</h2>
            {numberRow('maxChannelRetries', 'max-channel-retries')}
            {numberRow('maxSingleChannelRetries', 'max-single-channel-retries')}
            {numberRow('retryDelayMs', 'retry-delay', 'ms')}
          </section>}
          <section>
            <h2 className='wivre-policy-heading'>{t('system.retry.timeouts')}</h2>
            {numberRow('streamFirstEventTimeoutSeconds', 'stream-first-event-timeout', 's')}
            {numberRow('nonStreamResponseTimeoutSeconds', 'non-stream-response-timeout', 's')}
          </section>
          <div>
              <details className='wivre-disclosure'>
              <summary className='wivre-policy-heading'>{t('system.retry.routing')}</summary>
              <div className='space-y-4'>
                <div className='wivre-retry-grid'>
                  <div className='min-w-0 space-y-2'>
                    <Label htmlFor='load-balancer-strategy'>{t('system.retry.loadBalancerStrategy.label')}</Label>
                    <div className='text-muted-foreground text-sm'>{t('system.retry.loadBalancerStrategy.description')}</div>
                    <Select
                      value={formData.loadBalancerStrategy || 'adaptive'}
                      onValueChange={(value) => value && handleInputChange('loadBalancerStrategy', value)}
                    >
                      <SelectTrigger id='load-balancer-strategy' className='w-56'>
                        <SelectValue placeholder={t('system.retry.loadBalancerStrategy.placeholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='adaptive'>{t('system.retry.loadBalancerStrategy.options.adaptive')}</SelectItem>
                        <SelectItem value='failover'>{t('system.retry.loadBalancerStrategy.options.failover')}</SelectItem>
                        <SelectItem value='circuit-breaker'>{t('system.retry.loadBalancerStrategy.options.circuitBreaker')}</SelectItem>
                        <SelectItem value='round-robin'>{t('system.retry.loadBalancerStrategy.options.roundRobin')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className='min-w-0 space-y-2'>
                    <Label htmlFor='trace-sticky-mode'>{t('system.retry.traceStickyMode.label')}</Label>
                    <div className='text-muted-foreground text-sm'>{t('system.retry.traceStickyMode.description')}</div>
                    <Select
                      value={formData.traceStickyMode || 'PREFER_PREVIOUS_CHANNEL'}
                      onValueChange={(value) => value && handleInputChange('traceStickyMode', value)}
                    >
                      <SelectTrigger id='trace-sticky-mode' className='w-56'>
                        <SelectValue placeholder={t('system.retry.traceStickyMode.placeholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value='PREFER_PREVIOUS_CHANNEL'>
                          {t('system.retry.traceStickyMode.options.preferPreviousChannel')}
                        </SelectItem>
                        <SelectItem value='DISABLED'>{t('system.retry.traceStickyMode.options.disabled')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {formData.loadBalancerStrategy && (
                  <div className='bg-muted/50 rounded-md border p-3'>
                    <div className='text-muted-foreground text-xs leading-relaxed'>
                      {t(`system.retry.loadBalancerStrategy.documentation.${formData.loadBalancerStrategy}`)}
                    </div>
                  </div>
                )}
              </div>
              </details>
              <details className='wivre-disclosure'>
              <summary className='wivre-policy-heading'>{t('system.retry.failures')}</summary>
              <div className='flex items-center justify-between'>
                <div className='space-y-0.5'>
                  <Label htmlFor='empty-response-detection' className='text-base'>
                    {t('system.retry.emptyResponseDetection.label')}
                  </Label>
                  <div className='text-muted-foreground text-sm'>{t('system.retry.emptyResponseDetection.description')}</div>
                </div>
                <Switch
                  id='empty-response-detection'
                  checked={formData.emptyResponseDetection || false}
                  onCheckedChange={(checked) => handleInputChange('emptyResponseDetection', checked)}
                />
              </div>

              <Separator />

          <div className='space-y-4'>
            <div className='space-y-2'>
              <Label htmlFor='upstream-error-mode'>{t('system.retry.upstreamErrorPolicy.label')}</Label>
              <div className='text-muted-foreground mb-2 text-sm'>{t('system.retry.upstreamErrorPolicy.description')}</div>
              <Select
                value={formData.upstreamErrorPolicy?.mode || 'passthrough'}
                onValueChange={(value) => value && handleUpstreamErrorPolicyChange('mode', value)}
              >
                <SelectTrigger id='upstream-error-mode' className='w-56'>
                  <SelectValue placeholder={t('system.retry.upstreamErrorPolicy.placeholder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value='passthrough'>{t('system.retry.upstreamErrorPolicy.options.passthrough')}</SelectItem>
                  <SelectItem value='hidden'>{t('system.retry.upstreamErrorPolicy.options.hidden')}</SelectItem>
                  <SelectItem value='custom'>{t('system.retry.upstreamErrorPolicy.options.custom')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.upstreamErrorPolicy?.mode === 'custom' && (
              <div className='space-y-2'>
                <Label htmlFor='upstream-error-custom-message'>{t('system.retry.upstreamErrorPolicy.customMessage.label')}</Label>
                <Textarea
                  id='upstream-error-custom-message'
                  value={formData.upstreamErrorPolicy?.customMessage || ''}
                  onChange={(e) => handleUpstreamErrorPolicyChange('customMessage', e.target.value)}
                  placeholder={t('system.retry.upstreamErrorPolicy.customMessage.placeholder')}
                  className='min-h-20'
                />
              </div>
            )}
          </div>

          <Separator />

              {/* Auto Disable Channel */}
              <div id='auto-disable-channel' className='space-y-4'>
                <div className='flex items-center justify-between'>
                  <div className='space-y-0.5'>
                    <Label htmlFor='auto-disable-channel-enabled' className='text-base'>
                      {t('system.retry.autoDisableChannel.label')}
                    </Label>
                    <div className='text-muted-foreground text-sm'>{t('system.retry.autoDisableChannel.description')}</div>
                  </div>
                  <Switch
                    id='auto-disable-channel-enabled'
                    checked={formData.autoDisableChannel?.enabled || false}
                    onCheckedChange={(checked) => handleAutoDisableChannelChange('enabled', checked)}
                  />
                </div>

                <p className='text-muted-foreground text-sm'>{t('system.retry.autoDisableChannel.noDeleteCredential')}</p>

                {(formData.autoDisableChannel?.rules?.length ?? 0) === 0 && (
                  <Button type='button' variant='outline' size='sm' onClick={insertRecommendedAutoDisableRules}>
                    {t('system.retry.autoDisableChannel.recommendedRules')}
                  </Button>
                )}

                <ApiKeyAutoDisableRulesEditor
                  rules={(formData.autoDisableChannel?.rules ?? []) as ApiKeyAutoDisableRuleFormValue[]}
                  onChange={handleAutoDisableRulesChange}
                  allowDelete={false}
                />
              </div>
              </details>
            </div>


          <div hidden={!dirty} className='wivre-settings-save flex flex-wrap justify-end'>
            <Button type='button' variant='outline' disabled={!retryPolicy || updateRetryPolicy.isPending} onClick={resetPolicy}>
              {t('system.general.revert')}
            </Button>
            <Button type='submit' disabled={updateRetryPolicy.isPending} className='min-w-24'>
              {updateRetryPolicy.isPending ? <Loader2 className='h-4 w-4 animate-spin' /> : t('common.buttons.save')}
            </Button>
          </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}
