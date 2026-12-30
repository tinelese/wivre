'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  useUserAgentPassThroughSettings,
  useUpdateUserAgentPassThroughSettings,
  usePassThroughSettings,
  useUpdatePassThroughSettings,
  useUsageCostInjectionSettings,
  useUpdateUsageCostInjectionSettings,
} from '../data/system';

// How requests and responses are forwarded between clients and upstream
// channels. Every switch saves immediately.
export function ForwardingSettings() {
  const { t } = useTranslation();

  // User-Agent Pass-Through settings
  const { data: uaSettings, isLoading: isLoadingUASettings } = useUserAgentPassThroughSettings();
  const updateUASettings = useUpdateUserAgentPassThroughSettings();
  const [uaPassThroughEnabled, setUaPassThroughEnabled] = useState(false);

  // Pass-Through (request/response body) settings
  const { data: ptSettings, isLoading: isLoadingPTSettings } = usePassThroughSettings();
  const updatePTSettings = useUpdatePassThroughSettings();
  const [passThroughEnabled, setPassThroughEnabled] = useState(false);

  const { data: usageCostSettings, isLoading: isLoadingUsageCostSettings } = useUsageCostInjectionSettings();
  const updateUsageCostSettings = useUpdateUsageCostInjectionSettings();
  const [usageCostInjectionEnabled, setUsageCostInjectionEnabled] = useState(false);

  // Update UA pass-through state when loaded
  useEffect(() => {
    if (uaSettings) {
      setUaPassThroughEnabled(uaSettings.enabled);
    }
  }, [uaSettings]);

  // Update pass-through state when loaded
  useEffect(() => {
    if (ptSettings) {
      setPassThroughEnabled(ptSettings.enabled);
    }
  }, [ptSettings]);

  useEffect(() => {
    if (usageCostSettings) {
      setUsageCostInjectionEnabled(usageCostSettings.enabled);
    }
  }, [usageCostSettings]);

  const handleUAPassThroughChange = async (enabled: boolean) => {
    const previousValue = uaPassThroughEnabled;
    setUaPassThroughEnabled(enabled);
    try {
      await updateUASettings.mutateAsync({ enabled });
    } catch {
      // Revert state on error
      setUaPassThroughEnabled(previousValue);
    }
  };

  const handlePassThroughChange = async (enabled: boolean) => {
    const previousValue = passThroughEnabled;
    setPassThroughEnabled(enabled);
    try {
      await updatePTSettings.mutateAsync({ enabled });
    } catch {
      // Revert state on error
      setPassThroughEnabled(previousValue);
    }
  };

  const handleUsageCostInjectionChange = async (enabled: boolean) => {
    const previousValue = usageCostInjectionEnabled;
    setUsageCostInjectionEnabled(enabled);
    try {
      await updateUsageCostSettings.mutateAsync({ enabled });
    } catch {
      setUsageCostInjectionEnabled(previousValue);
    }
  };

  const rules = [
    { id: 'ua-pass-through', key: 'userAgentPassThrough', checked: uaPassThroughEnabled, change: handleUAPassThroughChange,
      disabled: !uaSettings || isLoadingUASettings || updateUASettings.isPending },
    { id: 'pass-through', key: 'passThrough', checked: passThroughEnabled, change: handlePassThroughChange,
      disabled: !ptSettings || isLoadingPTSettings || updatePTSettings.isPending },
    { id: 'usage-cost-injection', key: 'usageCostInjection', checked: usageCostInjectionEnabled, change: handleUsageCostInjectionChange,
      disabled: !usageCostSettings || isLoadingUsageCostSettings || updateUsageCostSettings.isPending },
  ];
  return (
    <section className='wivre-forwarding'>
      {rules.map(rule => (
        <div className='wivre-rule' key={rule.id}>
          <Label htmlFor={rule.id}>{t('system.' + rule.key + '.label')}</Label>
          <p id={rule.id + '-help'}>{t('system.' + rule.key + '.helpText')}</p>
          <Switch id={rule.id} aria-describedby={rule.id + '-help forwarding-policy'} checked={rule.checked}
            onCheckedChange={rule.change} disabled={rule.disabled} />
        </div>
      ))}
      <p id='forwarding-policy'>{t('system.forwarding.immediate')}</p>
    </section>
  );
}
