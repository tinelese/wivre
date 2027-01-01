import { RoutingPolicyFields } from '@/components/routing-policy';
import type { RetryPolicyInput } from '../data/system';

export type SystemRoutingChanges = Pick<RetryPolicyInput, 'loadBalancerStrategy' | 'traceStickyMode'>;

interface SystemRoutingFieldsProps {
  policy: SystemRoutingChanges & Pick<RetryPolicyInput, 'enabled' | 'maxChannelRetries'>;
  readOnly: boolean;
  disabled: boolean;
  onChange: (changes: SystemRoutingChanges) => void;
}

export function SystemRoutingFields({ policy, readOnly, disabled, onChange }: SystemRoutingFieldsProps) {
  return (
    <RoutingPolicyFields
      scope='system'
      readOnly={readOnly}
      automaticSwitching={!!policy.enabled && (policy.maxChannelRetries ?? 0) > 0}
      strategy={{
        value: policy.loadBalancerStrategy,
        onChange: (loadBalancerStrategy) => onChange({ loadBalancerStrategy }),
        disabled,
      }}
      reuse={{
        value: policy.traceStickyMode,
        onChange: (traceStickyMode) => {
          if (traceStickyMode === 'DISABLED' || traceStickyMode === 'PREFER_PREVIOUS_CHANNEL') onChange({ traceStickyMode });
        },
        disabled,
      }}
    />
  );
}
