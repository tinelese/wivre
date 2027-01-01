import { useTranslation } from 'react-i18next';
import { UserRound, SunMoon, PanelLeft, Globe, ShieldCheck, Info, Network, Forward, Cable, Gauge, Webhook, Terminal, Database, ArchiveRestore, Stethoscope, type LucideIcon } from 'lucide-react';
import { usePermissions } from '@/hooks/usePermissions';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import type { SystemTabKey } from '../system/pages';

export type Preference = 'profile' | 'appearance' | 'display';
export type Setting = Preference | SystemTabKey;
export type SettingGroup = 'personal' | 'gateway' | 'traffic' | 'data';
type Definition = [SettingGroup, Setting, LucideIcon, (SystemTabKey | 'notifications')?];

// Visual grouping is independent of old URL sections. Each search destination
// still opens the specific editor, including links shared by older clients.
const definitions: Definition[] = [
  ['personal', 'profile', UserRound],
  ['personal', 'appearance', SunMoon, 'notifications'],
  ['personal', 'display', PanelLeft],
  ['gateway', 'general', Globe, 'brand'],
  ['gateway', 'security', ShieldCheck],
  ['gateway', 'about', Info],
  ['traffic', 'retry', Network],
  ['traffic', 'forwarding', Forward],
  ['traffic', 'proxy', Cable],
  ['traffic', 'quota', Gauge],
  ['traffic', 'webhook', Webhook],
  ['traffic', 'claude-code', Terminal, 'codex'],
  ['data', 'storage', Database],
  ['data', 'backup', ArchiveRestore],
  ['data', 'diagnostics', Stethoscope],
];

export const groups: SettingGroup[] = ['personal', 'gateway', 'traffic', 'data'];

export function settingRoute(key: string): {url:string; params?:{section:string}; search?:{tab:string}} {
  if (['profile', 'appearance', 'display', 'notifications'].includes(key)) return { url: '/settings/' + key };
  const section = ['webhook', 'claude-code', 'codex'].includes(key) ? 'integrations'
    : ['retry', 'forwarding', 'proxy', 'quota'].includes(key) ? 'requests'
    : ['storage', 'backup', 'diagnostics'].includes(key) ? 'operations' : '';
  return { url: section ? '/system/$section' : '/system', params: section ? { section } : undefined, search: { tab: key } };
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/gu, '');
}

export function useSettingsDirectory(query = '') {
  const { t, i18n } = useTranslation();
  const { isOwner } = usePermissions();
  const { checkRouteAccess } = useRoutePermissions();
  const search = normalize(query);
  const languages = [...new Set([i18n.language, 'en', 'zh-CN'])];
  return definitions.flatMap(([group, key, icon, secondary]) => {
    if (group !== 'personal' && !checkRouteAccess('/system').hasAccess) return [];
    if (['backup', 'diagnostics'].includes(key) && !isOwner) return [];
    const matches = (target: string) => languages.some(lng =>
      ['wivre.setting.' + group, 'wivre.setting.' + target, 'wivre.find.' + target, 'system.lookup.' + target]
        .some(name => normalize(t(name, { lng, defaultValue: '' })).includes(search)));
    const sub = search && secondary && matches(secondary) ? secondary : null;
    if (search && !matches(key) && !sub) return [];
    const target = sub ?? key;
    return [{ group, key, icon, secondary, target, title: t('wivre.setting.' + key), ...settingRoute(target) }];
  });
}
