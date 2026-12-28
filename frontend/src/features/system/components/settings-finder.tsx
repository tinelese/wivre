import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Cable, Check, ChevronDown, Database, Search, SlidersHorizontal, Waypoints, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Input } from '@/components/ui/input';
import { SYSTEM_PAGES, type SystemTabKey } from '../pages';

const groups = [
  ['general', SlidersHorizontal], ['requests', Waypoints],
  ['integrations', Cable], ['operations', Database],
] as const;

function normalized(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/gu, '');
}

export function SettingsFinder({ active }: { active: SystemTabKey }) {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selectedCategory = groups.find(([category]) => SYSTEM_PAGES[category].tabs.some(tab => tab.key === active))?.[0] ?? 'general';
  const [mobileCategory, setMobileCategory] = useState<typeof groups[number][0]>(selectedCategory);
  useEffect(() => setMobileCategory(selectedCategory), [selectedCategory]);
  const mobileSection = useMemo(() => {
    const [category, Icon] = groups.find(([value]) => value === mobileCategory) ?? groups[0];
    const group = SYSTEM_PAGES[category];
    return {
      category,
      Icon,
      label: category === 'general' ? t('home.gatewaySettings') : t(group.titleKey),
      items: group.tabs.filter(item => !item.ownerOnly || isOwner),
    };
  }, [mobileCategory, isOwner, t]);
  const search = normalized(query);
  const sections = groups.map(([category, Icon]) => {
    const group = SYSTEM_PAGES[category];
    const label = category === 'general' ? t('home.gatewaySettings') : t(group.titleKey);
    const items = group.tabs.filter(item => !item.ownerOnly || isOwner).filter(({ key, labelKey }) =>
      !search || [label, key, ...['en', 'zh-CN'].flatMap(lng =>
        [t(labelKey, { lng }), t('system.lookup.' + key, { lng })])].some(term => normalized(term).includes(search)));
    return { category, Icon, label, items };
  });
  const count = sections.reduce((total, section) => total + section.items.length, 0);
  const close = () => { setQuery(''); setOpen(false); };
  useEffect(() => {
    close();
    document.getElementById('content')?.scrollTo(0, 0);
  }, [active]);

  return (
    <div className='wivre-setting-index' data-open={open} onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        if (query) { setQuery(''); input.current?.focus(); }
        else { setOpen(false); toggle.current?.focus(); }
      }
    }}>
      <button ref={toggle} type='button' className='wivre-index-toggle' data-testid='settings-directory'
        aria-controls={listId} aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal aria-hidden />{t('system.title')}<ChevronDown aria-hidden />
      </button>
      <div className='wivre-setting-quick' data-testid='mobile-settings-quick'>
        <div className='wivre-setting-quick-groups' role='group' aria-label={t('system.directory')}>
          {sections.map(section => (
            <button key={section.category} type='button'
              data-testid={'mobile-settings-section-' + section.category}
              aria-pressed={mobileCategory === section.category}
              onClick={() => setMobileCategory(section.category)}>
              <section.Icon aria-hidden />{section.label}
            </button>
          ))}
        </div>
        <nav className='wivre-setting-quick-tabs' aria-label={mobileSection.label}>
          {mobileSection.items.map(item => {
            const current = item.key === active;
            return mobileSection.category === 'general'
              ? <Link key={item.key} to='/system' search={item.key === 'webhook' ? {} : {tab:item.key}}
                  aria-current={current ? 'page' : undefined} data-testid={'mobile-settings-' + item.key} onClick={() => { document.getElementById('content')?.scrollTo(0,0); }}>
                  {t(item.labelKey)}
                </Link>
              : <Link key={item.key} to='/system/$section' params={{section:mobileSection.category}} search={item.key === 'webhook' ? {} : {tab:item.key}}
                  aria-current={current ? 'page' : undefined} data-testid={'mobile-settings-' + item.key} onClick={() => { document.getElementById('content')?.scrollTo(0,0); }}>
                  {t(item.labelKey)}
                </Link>;
          })}
        </nav>
      </div>
      <div id={listId} className='wivre-index-content'>
        <strong>{t('system.title')}</strong>
        <div className='wivre-setting-search' role='search'>
          <Search aria-hidden />
          <Input ref={input} data-testid='settings-find' value={query} aria-label={t('system.find')}
            placeholder={t('system.shortSearch')} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && count === 1) {
                event.preventDefault();
                document.getElementById(listId)?.querySelector('a')?.click();
              }
            }} />
          {query && <button type='button' aria-label={t('system.clearSearch')} onClick={() => {
            setQuery(''); input.current?.focus();
          }}><X aria-hidden /></button>}
        </div>
        <nav aria-label={t('system.title')} data-testid='system-categories'>
          <div data-testid={search ? 'settings-results' : undefined}>
            {search && <p role='status'>{t('system.matches', { count })}</p>}
            {sections.map(({ category, Icon, label, items }) => !items.length ? null : (
              <section key={category}>
                <h2><Icon aria-hidden />{label}</h2>
                {items.map(item => {
                  const current = item.key === active;
                  const props = {
                    'data-value': item.key,
                    'aria-current': current ? 'page' as const : undefined,
                    activeProps: { 'aria-current': current ? 'page' as const : undefined },
                    search: item.key === 'webhook' ? {} : { tab: item.key },
                    onClick: () => {
                      close();
                      if (open) toggle.current?.focus();
                      document.getElementById('content')?.scrollTo(0, 0);
                    },
                  };
                  const content = <><span>{t(item.labelKey)}</span>{current && <Check aria-hidden />}</>;
                  return category === 'general'
                    ? <Link key={item.key} to='/system' {...props}>{content}</Link>
                    : <Link key={item.key} to='/system/$section' params={{ section: category }} {...props}>{content}</Link>;
                })}
              </section>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
