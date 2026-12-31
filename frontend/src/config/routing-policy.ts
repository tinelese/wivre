export type RoutingScope = 'system' | 'model' | 'profile';

export interface RoutingOption {
  value: string;
  label: string;
  summary: string;
  description: string;
}

const strategies = [
  ['adaptive', 'adaptive'],
  ['failover', 'failover'],
  ['circuit-breaker', 'circuitBreaker'],
  ['round-robin', 'roundRobin'],
] as const;

const strategyOptions: RoutingOption[] = strategies.map(([value, key]) => ({
  value,
  label: `system.retry.loadBalancerStrategy.options.${key}`,
  summary: `system.retry.loadBalancerStrategy.summary.${key}`,
  description: `system.retry.loadBalancerStrategy.documentation.${value}`,
}));

// System settings use the GraphQL enum. Model and profile overrides use
// lower-case strings and can independently inherit either field.
export function routingOptions(scope: RoutingScope) {
  const reuse: RoutingOption[] = [
    {
      value: scope === 'system' ? 'PREFER_PREVIOUS_CHANNEL' : 'prefer_previous_channel',
      label: 'system.retry.traceStickyMode.options.preferPreviousChannel',
      summary: 'system.retry.traceStickyMode.summary.preferPreviousChannel',
      description: 'system.retry.traceStickyMode.description',
    },
    {
      value: scope === 'system' ? 'DISABLED' : 'disabled',
      label: 'system.retry.traceStickyMode.options.disabled',
      summary: 'system.retry.traceStickyMode.summary.disabled',
      description: 'system.retry.traceStickyMode.disabledDescription',
    },
  ];
  if (scope === 'system') return { strategy: strategyOptions, reuse };

  const model = scope === 'model';
  const inherited = (label: string, description: string): RoutingOption => ({ value: 'default', label, summary: description, description });
  const defaultStrategy = model
    ? inherited('models.fields.routingSystemDefault', 'models.fields.routingInheritanceDescription')
    : inherited('apikeys.profiles.loadBalancerStrategyPlaceholder', 'apikeys.profiles.loadBalancerStrategyDescription');
  const defaultReuse = model
    ? inherited('models.fields.routingSystemDefault', 'models.fields.reuseInheritanceDescription')
    : inherited('apikeys.profiles.traceStickyModePlaceholder', 'apikeys.profiles.traceStickyModeDescription');
  return { strategy: [defaultStrategy, ...strategyOptions], reuse: [defaultReuse, ...reuse] };
}
