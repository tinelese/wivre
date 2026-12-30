import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export type APIKeyStrategyValue = 'sticky' | 'random' | 'round_robin' | 'round_robin_success' | 'priority' | 'fixed';

// GraphQL `Int` is a signed 32-bit value, so the switch-after count must stay
// within this range or the save would be rejected by the server.
const GRAPHQL_INT_MAX = 2147483647;

interface ApiKeyStrategyFieldsProps {
  value: APIKeyStrategyValue;
  switchAfter: number;
  onChange: (value: APIKeyStrategyValue) => void;
  onSwitchAfterChange: (value: number) => void;
}

export function ApiKeyStrategyFields({ value, switchAfter, onChange, onSwitchAfterChange }: ApiKeyStrategyFieldsProps) {
  const { t } = useTranslation();

  const rotating = value === 'round_robin' || value === 'round_robin_success';
  const strategies: { id: APIKeyStrategyValue; label: string; detail: string }[] = [
    { id: 'sticky', label: t('channels.dialogs.fields.apiKeyStrategy.options.sticky'), detail: t('channels.keyPolicy.sticky') },
    { id: 'random', label: t('channels.dialogs.fields.apiKeyStrategy.options.random'), detail: t('channels.keyPolicy.random') },
    { id: 'round_robin', label: t('channels.dialogs.fields.apiKeyStrategy.options.roundRobin'), detail: t('channels.keyPolicy.roundRobin') },
    { id: 'round_robin_success', label: t('channels.dialogs.fields.apiKeyStrategy.options.roundRobinSuccess'), detail: t('channels.keyPolicy.success') },
    { id: 'priority', label: t('channels.dialogs.fields.apiKeyStrategy.options.priority'), detail: t('channels.keyPolicy.priority') },
    { id: 'fixed', label: t('channels.dialogs.fields.apiKeyStrategy.options.fixed'), detail: t('channels.keyPolicy.fixed') },
  ];
  return (
    <div className='grid gap-2'>
      <label htmlFor='channel-key-policy'>{t('channels.dialogs.fields.apiKeyStrategy.label')}</label>
      <Select value={value} onValueChange={(next) => onChange(next as APIKeyStrategyValue)}>
        <SelectTrigger id='channel-key-policy' aria-describedby='channel-key-policy-note' data-testid='channel-api-key-strategy-select'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {strategies.map(({ id, label }) => <SelectItem value={id} key={id} data-strategy={id}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <p id='channel-key-policy-note' className='text-muted-foreground text-xs'>
        {strategies.find(({ id }) => id === value)?.detail ?? t('channels.dialogs.fields.apiKeyStrategy.tooltip')}
      </p>
      {rotating && (
        <label className='flex items-center justify-between gap-3'>
          <span>{t('channels.dialogs.fields.apiKeyRoundRobinSwitchAfter.label')}</span>
          <Input
            type='number'
            min={1}
            max={GRAPHQL_INT_MAX}
            value={switchAfter}
            onChange={(event) => onSwitchAfterChange(Math.max(1, Math.min(parseInt(event.target.value, 10) || 1, GRAPHQL_INT_MAX)))}
            className='w-24'
            data-testid='channel-api-key-round-robin-input'
          />
        </label>
      )}
    </div>
  );
}
