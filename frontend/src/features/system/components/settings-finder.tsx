import { useId, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronRight, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Input } from '@/components/ui/input';
import { SYSTEM_PAGES, type SystemPageKey } from '../pages';

function normalized(value: string) {
  return value.toLowerCase().normalize('NFKC').replace(/[\s_-]+/gu, '');
}

export function SettingsFinder() {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const resultsId = useId();
  const [query, setQuery] = useState('');
  const [directory, setDirectory] = useState(false);
  const search = normalized(query);
  const open = !!search || directory;
  const close = () => { setDirectory(false); setQuery(''); };
  const matches = open ? (Object.keys(SYSTEM_PAGES) as SystemPageKey[]).flatMap((category) => {
    const section = SYSTEM_PAGES[category];
    const label = category === 'general' ? t('home.gatewaySettings') : t(section.titleKey);
    return section.tabs.flatMap(({ key, labelKey, ownerOnly }) => {
      if (ownerOnly && !isOwner) return [];
      const title = t(labelKey);
      const aliases = t('system.lookup.' + key);
      const terms = [key, title, label, t(labelKey, { lng: 'en' }), t(labelKey, { lng: 'zh-CN' }), aliases];
      if (!terms.some((term) => normalized(term).includes(search))) return [];
      return [{ key, title, category, label, aliases }];
    });
  }) : [];

  return (
    <div className='wivre-finder' role='search' onKeyDown={(event) => {
      if (event.key === 'Escape' && open) { event.preventDefault(); close(); }
    }}>
      <div>
        <Search aria-hidden />
        <Input
          aria-label={t('system.find')}
          aria-controls={open ? resultsId : undefined}
          data-testid='settings-find'
          placeholder={t('system.find')}
          value={query}
          onChange={(event) => { setDirectory(false); setQuery(event.target.value); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && matches.length === 1) {
              event.preventDefault();
              document.getElementById(resultsId)?.querySelector('a')?.click();
            }
          }}
        />
        <button className='wivre-settings-directory' type='button' data-testid='settings-directory'
          aria-expanded={open} aria-controls={open ? resultsId : undefined}
          aria-label={open ? t('system.clearSearch') : t('system.directory')}
          onClick={() => open ? close() : setDirectory(true)}>
          {open ? <X aria-hidden /> : t('system.directory')}
        </button>
      </div>
      {open && (
        <section id={resultsId} aria-label={t('system.find')} data-testid='settings-results'>
          <span role='status'>{t('system.matches', { count: matches.length })}</span>
          {matches.map(({ key, title, category, label, aliases }) => {
            const content = <><span><strong>{title}</strong> · {label}<small>{aliases}</small></span><ChevronRight aria-hidden /></>;
            return category === 'general'
              ? <Link key={key} to='/system' search={{ tab: key }} onClick={close}>{content}</Link>
              : <Link key={key} to='/system/$section' params={{ section: category }} search={{ tab: key }} onClick={close}>{content}</Link>;
          })}
        </section>
      )}
    </div>
  );
}
