import { useId, useState } from 'react';
import { useController } from 'react-hook-form';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { routingOptions, type RoutingOption, type RoutingScope } from '@/config/routing-policy';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface RoutingField {
  value?: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}

interface RoutingSelectProps {
  id: string;
  label: string;
  field: RoutingField;
  options: RoutingOption[];
  note?: string;
}

function RoutingSelect({ id, label, field, options, note }: RoutingSelectProps) {
  const { t } = useTranslation();
  const selected = options.find((option) => option.value === field.value) ?? options[0];
  return (
    <div className='grid min-w-0 content-start gap-2'>
      <Label htmlFor={id}>{t(label)}</Label>
      <Select value={selected.value} disabled={field.disabled} onValueChange={(value) => value && field.onChange(value)}>
        <SelectTrigger
          id={id}
          className='min-h-11 w-full min-w-0'
          aria-describedby={id + '-hint'}
          aria-invalid={!!field.error}
        >
          <SelectValue>{t(selected.label)}</SelectValue>
        </SelectTrigger>
        <SelectContent className='w-[max(19rem,var(--radix-select-trigger-width))]'>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} textValue={t(option.label)} className='min-h-12 py-2'>
              <span className='grid min-w-0 gap-0.5 whitespace-normal'>
                <span className='font-medium'>{t(option.label)}</span>
                <span className='text-muted-foreground text-xs leading-relaxed'>{t(option.summary)}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id={id + '-hint'} className={field.error ? 'text-destructive text-sm' : 'text-muted-foreground text-[.8125rem] leading-relaxed'}>
        {field.error || t(selected.description)}
        {note && !field.error && <span className='text-foreground mt-1 block font-medium'>{t(note)}</span>}
      </p>
    </div>
  );
}

interface RoutingPolicyFieldsProps {
  scope: RoutingScope;
  strategy: RoutingField;
  reuse: RoutingField;
  readOnly?: boolean;
  automaticSwitching?: boolean;
}

export function RoutingPolicyFields({ scope, strategy, reuse, readOnly = false, automaticSwitching }: RoutingPolicyFieldsProps) {
  const { t } = useTranslation();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const options = routingOptions(scope);
  const system = scope === 'system';
  const noSwitch = system && automaticSwitching === false && (strategy.value === 'failover' || strategy.value === 'circuit-breaker');
  const reuseDuringRotation = strategy.value === 'round-robin' && reuse.value === (system ? 'PREFER_PREVIOUS_CHANNEL' : 'prefer_previous_channel');
  return (
    <div className='grid min-w-0 gap-3' data-routing-scope={scope}>
      <p className='text-muted-foreground text-[.8125rem] leading-relaxed'>{t(`system.retry.routingScope.${scope}`)}</p>
      <div className='grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-4'>
        <RoutingSelect
          id={system ? 'load-balancer-strategy' : id + '-strategy'}
          label='system.retry.loadBalancerStrategy.label'
          field={readOnly ? { ...strategy, disabled: true } : strategy}
          options={options.strategy}
          note={noSwitch ? 'system.retry.loadBalancerStrategy.noSwitch' : undefined}
        />
        <RoutingSelect
          id={system ? 'trace-sticky-mode' : id + '-reuse'}
          label='system.retry.traceStickyMode.label'
          field={readOnly ? { ...reuse, disabled: true } : reuse}
          options={options.reuse}
          note={reuseDuringRotation ? 'system.retry.traceStickyMode.roundRobin' : undefined}
        />
      </div>
      <div className='rounded-lg bg-muted/50 px-3'>
        {readOnly ? (
          <p className='py-3 text-sm font-medium'>{t('system.retry.loadBalancerStrategy.description')}</p>
        ) : (
          <button
            type='button'
            aria-expanded={expanded}
            aria-controls={id + '-guide'}
            className='flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left text-[.8125rem] leading-relaxed'
            onClick={() => setExpanded((value) => !value)}
          >
            {t('system.retry.loadBalancerStrategy.description')}
            <ChevronDown aria-hidden className={`size-4 shrink-0 ${expanded ? 'rotate-180' : ''}`} />
          </button>
        )}
        <ol id={id + '-guide'} hidden={!readOnly && !expanded} className='list-decimal space-y-1.5 pb-3 pl-4 text-[.8125rem] leading-relaxed'>
          <li>{t('system.retry.routingGuide.eligibility')}</li>
          <li>{t('system.retry.routingGuide.tier')}</li>
          <li>{t('system.retry.routingGuide.reuse')}</li>
          <li>{t('system.retry.routingGuide.weight')}</li>
          <li>{t('system.retry.routingGuide.retry')}</li>
        </ol>
      </div>
    </div>
  );
}

// Rendered inside the existing form provider, including each profile in a
// field array. Inheritance is saved as "default", never a copy of today's value.
export function RoutingPolicyOverrides({ profile }: { profile?: 'profile' | `profiles.${number}` }) {
  const strategy = useController({ name: profile ? `${profile}.loadBalanceStrategy` : 'loadBalancerStrategy' });
  const reuse = useController({ name: profile ? `${profile}.traceStickyMode` : 'traceStickyMode' });
  return (
    <RoutingPolicyFields
      scope={profile ? 'profile' : 'model'}
      strategy={{ ...strategy.field, error: strategy.fieldState.error?.message }}
      reuse={{ ...reuse.field, error: reuse.fieldState.error?.message }}
    />
  );
}
